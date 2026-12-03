import express, { type Request, type Response } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import multer from 'multer';
import { exiftool } from 'exiftool-vendored';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { ImageModel } from './models/Image';
import { WarningConfigModel } from './models/WarningConfig';
import { parseImageSearch, buildImageSearchFilter, imageSearchSort, InvalidImageSearch } from './services/imageSearch';

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/calypso';

// Middleware
app.use(express.json());
app.use(cors());

// Use memory storage so we have access to req.file.buffer
const upload = multer({ storage: multer.memoryStorage() });

// Connect to Local MongoDB
mongoose
  .connect(MONGO_URI)
  .then(() => console.log(`[Calypso Server] Connected to local MongoDB at ${MONGO_URI}`))
  .catch((err) => console.error('[Calypso Server] MongoDB connection error:', err));

// Helper to ensure a config document always exists in MongoDB
async function getOrCreateConfig() {
  let config = await WarningConfigModel.findOne({ key: 'default' });
  if (!config) {
    config = await WarningConfigModel.create({ key: 'default', customFields: [] });
  }
  return config;
}

// Helper to dynamically update the warning metadata based on watchlist config
const DEFAULT_WATCHLIST_FIELDS = [
  // Timestamp
  'DateTime',
  'DateTimeOriginal',
  'DateTimeDigitized',
  'CreateDate',
  'ModifyDate',
  'DateTimeCreated',
  // Device
  'Make',
  'Model',
  'Software',
  'LensModel',
  'BodySerialNumber',
  'SerialNumber',
  // Identity
  'Artist',
  'Copyright',
  'OwnerName',
  'CameraOwnerName',
  'UserComment',
];

function addMetadataKeyConditions(orConditions: Record<string, any>[], rawKey: string) {
  const trimmed = rawKey.trim();
  if (!trimmed) return;

  const keysToCheck = new Set<string>([trimmed, trimmed.toLowerCase()]);
  for (const key of keysToCheck) {
    orConditions.push({ [`metadata.${key}`]: { $exists: true, $nin: [null, ''] } });
    // Also handle exiftool object values that store the value under `.rawValue`
    orConditions.push({ [`metadata.${key}.rawValue`]: { $exists: true, $nin: [null, ''] } });
  }
}

async function buildWarningsFilter(warningsOnly: boolean) {
  if (!warningsOnly) return {};

  const config = await WarningConfigModel.findOne({ key: 'default' });
  const customFields: string[] = Array.isArray(config?.customFields)
    ? config.customFields
    : [];

  const orConditions: Record<string, any>[] = [
    { 'location.latitude': { $exists: true, $ne: null } },
    { 'location.longitude': { $exists: true, $ne: null } },
  ];

  for (const field of [...DEFAULT_WATCHLIST_FIELDS, ...customFields]) {
    addMetadataKeyConditions(orConditions, field);
  }

  return { $or: orConditions };
}

// POST Image upload and metadata extraction route
app.post('/api/images/upload', upload.single('image'), async (req: Request, res: Response) => {
  let tempFilePath: string | null = null;
  
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file uploaded.' });
    }

    // Validate the uploaded JPEG before processing or storing it
    const validExtension = /\.jpe?g$/i.test(req.file.originalname);
    const validMimeType = req.file.mimetype === 'image/jpeg';

    const buffer = req.file.buffer;
    const validJpegHeader =
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;

    if (!validExtension || !validMimeType || !validJpegHeader) {
      return res.status(400).json({
        error: 'Invalid JPEG file. Please upload a valid .jpg or .jpeg image.',
      });
    }

    // Write the memory buffer to a temporary file so exiftool can read it
    tempFilePath = path.join(os.tmpdir(), `calypso-temp-${Date.now()}-${req.file.originalname}`);
    fs.writeFileSync(tempFilePath, req.file.buffer);

    // Extract metadata using exiftool-vendored
    const tags = await exiftool.read(tempFilePath);

    // Immediately clean up the temporary file
    fs.unlinkSync(tempFilePath);
    tempFilePath = null;

    // Parse location data if GPS tags exist
    let locationData = undefined;
    if (tags.GPSLatitude && tags.GPSLongitude) {
      locationData = {
        latitude: tags.GPSLatitude,
        longitude: tags.GPSLongitude,
        altitude: typeof tags.GPSAltitude === 'number' ? tags.GPSAltitude : undefined,
      };
    }

    // Construct and save the document containing BOTH the binary buffer and metadata
    const newImageRecord = new ImageModel({
      filename: `${Date.now()}-${req.file.originalname}`,
      originalName: req.file.originalname,
      contentType: req.file.mimetype,
      fileSize: req.file.size,
      data: req.file.buffer, // Saves the actual image file inside MongoDB for future processing
      location: locationData,
      metadata: {
        make: tags.Make,
        model: tags.Model,
        dateTimeOriginal: tags.DateTimeOriginal,
        iso: tags.ISO,
        exposureTime: tags.ExposureTime,
        fNumber: tags.FNumber,
        ...tags,
      },
    });

    await newImageRecord.save();

    res.status(201).json({
      message: 'Image binary and metadata successfully stored in MongoDB!',
      id: newImageRecord._id,
      originalName: newImageRecord.originalName,
      size: newImageRecord.fileSize,
      location: locationData,
    });
  } catch (error) {
    // Ensure temp file cleanup happens even if an error occurs mid-process
    if (tempFilePath && fs.existsSync(tempFilePath)) {
      try { fs.unlinkSync(tempFilePath); } catch {}
    }
    console.error('Error processing and saving image:', error);
    res.status(500).json({ error: 'Failed to process and store image in database.' });
  }
});

// GET count of all stored image records
app.get('/api/images/count', async (req: Request, res: Response) => {
  try {
    const options = parseImageSearch(req.query);
    const warningFilter = await buildWarningsFilter(options.privacy !== 'all');
    const filter = buildImageSearchFilter(options, warningFilter);
    const count = await ImageModel.countDocuments(filter);
    res.status(200).json({ count });
  } catch (error) {
    if (error instanceof InvalidImageSearch) return res.status(400).json({ error: error.message });
    console.error('Error counting images:', error);
    res.status(500).json({ error: 'Failed to retrieve image count.' });
  }
});

// GET list the latest stored images/metadata records
app.get('/api/images', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 10;
    const skip = parseInt(req.query.skip as string) || 0;

    const options = parseImageSearch(req.query);
    const warningFilter = await buildWarningsFilter(options.privacy !== 'all');
    const filter = buildImageSearchFilter(options, warningFilter);

    const images = await ImageModel.find(filter, { data: 0 }) // Exclude the heavy binary buffer field
      .sort(imageSearchSort(options.sort))
      .skip(skip)
      .limit(limit);

    res.status(200).json(images);
  } catch (error) {
    if (error instanceof InvalidImageSearch) return res.status(400).json({ error: error.message });
    console.error('Error fetching image list:', error);
    res.status(500).json({ error: 'Failed to retrieve image list.' });
  }
});

// GET retrieve detailed information of file id
app.get('/api/images/file/:id', async (req: Request, res: Response) => {
  try {
    const imageDoc = await ImageModel.findById(req.params.id);
    if (!imageDoc) {
      return res.status(404).json({ error: 'Image not found in database.' });
    }

    res.setHeader('Content-Type', imageDoc.contentType);
    if (req.query.download === 'true') {
      res.attachment(imageDoc.originalName || imageDoc.filename);
    }
    res.send(imageDoc.data);
  } catch (error) {
    console.error('Error retrieving image binary:', error);
    res.status(500).json({ error: 'Failed to retrieve image.' });
  }
});

// Remove selected metadata from a stored JPEG
app.patch('/api/images/:id/metadata', async (req: Request, res: Response) => {
  let tempDir: string | undefined;

  try {
    const allowedFields = [
      'GPSLatitude', 'GPSLongitude', 'GPSAltitude',
      'GPSLatitudeRef', 'GPSLongitudeRef', 'GPSAltitudeRef',
      'DateTimeOriginal', 'CreateDate', 'ModifyDate',
      'Make', 'Model', 'Software', 'LensModel',
      'BodySerialNumber', 'SerialNumber',
      'Artist', 'Copyright', 'OwnerName',
      'CameraOwnerName', 'UserComment',
      'ISO', 'ExposureTime', 'FNumber'
    ];

    const fields = req.body?.fields;

    if (
      !Array.isArray(fields) ||
      fields.length === 0 ||
      !fields.every(field => allowedFields.includes(field))
    ) {
      return res.status(400).json({
        error: 'Select valid metadata fields to remove.'
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid image ID.' });
    }

    const image = await ImageModel.findById(req.params.id);

    if (!image) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'calypso-'));
    const tempPath = path.join(tempDir, 'image.jpg');

    fs.writeFileSync(tempPath, image.data);

    const tagsToRemove = Object.fromEntries(
      fields.map(field => [field, null])
    );

    await exiftool.write(tempPath, tagsToRemove, [
      '-overwrite_original'
    ]);

    const updatedTags = await exiftool.read(tempPath);

    const remainingFields = fields.filter(
      field => Reflect.get(updatedTags, field) != null
    );

    if (remainingFields.length > 0) {
      return res.status(422).json({
        error: 'Some selected metadata could not be removed.',
        remainingFields
      });
    }

    const updatedBuffer = fs.readFileSync(tempPath);

    image.data = updatedBuffer;
    image.fileSize = updatedBuffer.length;

    image.metadata = {
      ...updatedTags,
      make: updatedTags.Make,
      model: updatedTags.Model,
      dateTimeOriginal: updatedTags.DateTimeOriginal?.toString(),
      iso: updatedTags.ISO,
      exposureTime: updatedTags.ExposureTime,
      fNumber: updatedTags.FNumber
    };

    image.location =
  updatedTags.GPSLatitude != null &&
  updatedTags.GPSLongitude != null &&
  Number.isFinite(Number(updatedTags.GPSLatitude)) &&
  Number.isFinite(Number(updatedTags.GPSLongitude))
    ? {
        latitude: Number(updatedTags.GPSLatitude),
        longitude: Number(updatedTags.GPSLongitude),
        altitude: updatedTags.GPSAltitude
      }
    : undefined;

    image.markModified('metadata');
    image.markModified('location');

    await image.save();

    const result = image.toObject();
    Reflect.deleteProperty(result, 'data');

    return res.status(200).json(result);

  } catch (error) {
    console.error('Metadata removal failed:', error);

    return res.status(500).json({
      error: 'Failed to remove selected metadata.'
    });
  } finally {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
});

// GET saved custom warning fields from MongoDB
app.get('/api/settings/warnings', async (_req: Request, res: Response) => {
  try {
    const config = await getOrCreateConfig();
    res.status(200).json({ customFields: config.customFields });
  } catch (error) {
    console.error('Error fetching warning settings:', error);
    res.status(500).json({ error: 'Failed to load custom warning fields.' });
  }
});

app.put('/api/settings/warnings', async (req: Request, res: Response) => {
  try {
    const rawFields = Array.isArray(req.body?.customFields) ? req.body.customFields : [];

    const seen = new Set<string>();
    const cleanedFields: string[] = [];
    for (const item of rawFields) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        cleanedFields.push(trimmed);
      }
    }

    const config = await getOrCreateConfig();
    config.customFields = cleanedFields;
    await config.save();

    res.status(200).json({ customFields: config.customFields });
  } catch (error) {
    console.error('Error saving warning settings:', error);
    res.status(500).json({ error: 'Failed to save custom warning fields.' });
  }
});

/* ------------------------ Navigation Page Bulk Metadata Removal ----------------------------*/
const SAFE_TAG_NAME_REGEX = /^[A-Za-z0-9_:-]+$/; // ensure names are used by EXIFTool

function sanitizeTagNames(rawFields: unknown): string[] {
  if (!Array.isArray(rawFields)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of rawFields) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || !SAFE_TAG_NAME_REGEX.test(trimmed)) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      cleaned.push(trimmed);
    }
  }
  return cleaned;
}

// MOST of the read-only keys that I can find
const NON_REMOVABLE_READ_KEYS = new Set([
  'SourceFile',
  'errors',
  'warning',
  'ExifToolVersion',
  'FileName',
  'Directory',
  'FileSize',
  'FileModifyDate',
  'FileAccessDate',
  'FileInodeChangeDate',
  'FilePermissions',
  'FileType',
  'FileTypeExtension',
  'MIMEType',
  'ImageWidth',
  'ImageHeight',
  'EncodingProcess',
  'BitsPerSample',
  'ColorComponents',
  'YCbCrSubSampling',
  'Orientation',
]);

function buildNormalizedMetadata(updatedTags: Record<string, any>): Record<string, any> {
  return {
    ...updatedTags,
    make: updatedTags.Make,
    model: updatedTags.Model,
    dateTimeOriginal: updatedTags.DateTimeOriginal?.toString(),
    iso: updatedTags.ISO,
    exposureTime: updatedTags.ExposureTime,
    fNumber: updatedTags.FNumber,
  };
}

function buildLocationFromTags(updatedTags: Record<string, any>) {
  if (
    updatedTags.GPSLatitude != null &&
    updatedTags.GPSLongitude != null &&
    Number.isFinite(Number(updatedTags.GPSLatitude)) &&
    Number.isFinite(Number(updatedTags.GPSLongitude))
  ) {
    return {
      latitude: Number(updatedTags.GPSLatitude),
      longitude: Number(updatedTags.GPSLongitude),
      altitude: updatedTags.GPSAltitude,
    };
  }
  return undefined;
}

async function applyMetadataRemoval(
  image: any,
  selectFieldsToRemove: (detectedTags: Record<string, any>) => string[]
) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'calypso-'));
  try {
    const tempPath = path.join(tempDir, 'image.jpg');
    fs.writeFileSync(tempPath, image.data);

    const detectedTags = await exiftool.read(tempPath);
    const fieldsToRemove = selectFieldsToRemove(detectedTags);

    if (fieldsToRemove.length > 0) {
      const tagsToRemove = Object.fromEntries(
        fieldsToRemove.map((field) => [field, null])
      );
      await exiftool.write(tempPath, tagsToRemove, ['-overwrite_original']);
    }

    const updatedTags = await exiftool.read(tempPath);
    const updatedBuffer = fs.readFileSync(tempPath);

    const nextMetadata: Record<string, any> = buildNormalizedMetadata(updatedTags);
    const lowerRemoved = new Set(fieldsToRemove.map((f) => f.toLowerCase()));
    for (const key of Object.keys(nextMetadata)) {
      if (lowerRemoved.has(key.toLowerCase())) {
        delete nextMetadata[key];
      }
    }

    image.data = updatedBuffer;
    image.fileSize = updatedBuffer.length;
    image.metadata = nextMetadata;
    image.location = buildLocationFromTags(updatedTags);

    image.markModified('metadata');
    image.markModified('location');
    await image.save();

    return updatedTags;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

// Remove custom tags
const removeMetadataFieldsFromDoc = (image: any, fields: string[]) =>
  applyMetadataRemoval(image, () => fields);

// Remove all detected writable tags except read-only keys
const stripDetectedMetadataFromDoc = (image: any) =>
  applyMetadataRemoval(image, (detectedTags) =>
    Object.entries(detectedTags)
      .filter(
        ([key, value]) =>
          !NON_REMOVABLE_READ_KEYS.has(key) && value !== undefined && value !== null
      )
      .map(([key]) => key)
  );

// POST remove all currently configured custom watchlist tags from all stored images
app.post('/api/images/metadata/clear-custom', async (_req: Request, res: Response) => {
  try {
    const config = await getOrCreateConfig();
    const targetFields = sanitizeTagNames(config.customFields);

    if (targetFields.length === 0) {
      return res.status(400).json({
        error: 'No valid custom warning metadata tags configured.',
      });
    }

    const images = await ImageModel.find({});
    let processedCount = 0;

    for (const image of images) {
      await removeMetadataFieldsFromDoc(image, targetFields);
      processedCount += 1;
    }

    return res.status(200).json({
      message: `Removed custom metadata tags (${targetFields.join(', ')}) from ${processedCount} image(s).`,
      removedFields: targetFields,
      processedCount,
    });
  } catch (error) {
    console.error('Bulk custom metadata removal failed:', error);
    return res.status(500).json({
      error: 'Failed to remove custom metadata tags from all files.',
    });
  }
});

// POST remove all writable tags from all stored images
app.post('/api/images/metadata/strip-all', async (_req: Request, res: Response) => {
  try {
    const images = await ImageModel.find({});
    let processedCount = 0;

    for (const image of images) {
      await stripDetectedMetadataFromDoc(image);
      processedCount += 1;
    }

    return res.status(200).json({
      message: `Stripped detected metadata from ${processedCount} image(s).`,
      processedCount,
    });
  } catch (error) {
    console.error('Bulk strip-all metadata failed:', error);
    return res.status(500).json({
      error: 'Failed to strip metadata from all files.',
    });
  }
});

app.listen(PORT, () => {
  console.log(`[Calypso Server] Running on http://localhost:${PORT}`);
});