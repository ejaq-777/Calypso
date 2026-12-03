// src/Warnings.tsx
import { useState } from 'react';
import { type PageProps, type ImageRecord } from './types';
// Metadata fields that may expose sensitive information
const SENSITIVE_METADATA_FIELDS = {
  timestamp: [
    'DateTime',
    'DateTimeOriginal',
    'DateTimeDigitized',
    'CreateDate',
    'ModifyDate',
    'DateTimeCreated',
  ],
  device: [
    'Make',
    'Model',
    'Software',
    'LensModel',
    'BodySerialNumber',
    'SerialNumber',
  ],
  identity: [
    'Artist',
    'Copyright',
    'OwnerName',
    'CameraOwnerName',
    'UserComment',
  ],
};

const REMOVABLE_FIELDS = [
  'GPSLatitude', 'GPSLongitude', 'GPSAltitude',
  'GPSLatitudeRef', 'GPSLongitudeRef', 'GPSAltitudeRef',
  'DateTimeOriginal', 'CreateDate', 'ModifyDate',
  'Make', 'Model', 'Software', 'LensModel',
  'BodySerialNumber', 'SerialNumber',
  'Artist', 'Copyright', 'OwnerName',
  'CameraOwnerName', 'UserComment',
  'ISO', 'ExposureTime', 'FNumber'
];

// CUSTOM WARNINGS FIELDS
const formatTagValue = (val: unknown): string => {
  if (val && typeof val === 'object' && 'rawValue' in val) {
    return String((val as { rawValue: unknown }).rawValue ?? '');
  }
  return String(val ?? '');
};

export default function Warnings({
  setCurrentView,
  selectedImage,
  setSelectedImage,
  customFields
}: PageProps) {
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const toggleField = (field: string) => {
    setSelectedFields(previous =>
      previous.includes(field)
        ? previous.filter(item => item !== field)
        : [...previous, field]
    );
  };

  const removeSelectedMetadata = async () => {
    if (!selectedImage || selectedFields.length === 0) return;

    setRemoving(true);
    setMessage('');
    setError('');

    try {
      const response = await fetch(
        `/api/images/${selectedImage._id}/metadata`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            fields: selectedFields
          })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Metadata removal failed.');
      }

      setSelectedImage(result as ImageRecord);
      setSelectedFields([]);
      setMessage('Selected metadata removed successfully.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong.'
      );
    } finally {
      setRemoving(false);
    }
  };
  // Extract metadata from the selected image
  const metadata = selectedImage?.metadata || {};

  // Detect sensitive metadata fields
  const detectSensitiveFields = (fields: string[]) => {
    return fields.filter((field) => {
      const value = metadata[field];
      return value !== undefined && value !== null && value !== '';
    });
  };

  const customWarnings = customFields
    .map((targetField) => {
      const matchedKey = Object.keys(metadata).find(
        (k) => k.toLowerCase() === targetField.toLowerCase()
      );
      if (!matchedKey) return null;
      const val = metadata[matchedKey];
      if (val === undefined || val === null || val === '') return null;
      return { label: matchedKey, value: formatTagValue(val) };
    })
    .filter((entry): entry is { label: string; value: string } => entry !== null);

  const timestampWarnings = detectSensitiveFields(
    SENSITIVE_METADATA_FIELDS.timestamp
  );

  const deviceWarnings = detectSensitiveFields(
    SENSITIVE_METADATA_FIELDS.device
  );

  const identityWarnings = detectSensitiveFields(
    SENSITIVE_METADATA_FIELDS.identity
  );

  const hasSensitiveMetadata =
    timestampWarnings.length > 0 ||
    deviceWarnings.length > 0 ||
    identityWarnings.length > 0 ||
    customWarnings.length > 0;
  return (
    <div>
      <div style={{ position: 'fixed' }}>
          <img src="./src/assets/calypsoLogo.svg" width="160" height="160" />
          <p>Metadata Privacy</p>
          <p>Manager</p>

          {/* Navigation Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxWidth: '200px', margin: '20px auto'}}>
            <button 
            onClick={() => {
              setCurrentView('App'); 
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }} 
            style={{ padding: '8px 16px', minWidth:'100px', cursor: 'pointer' }}
            >
              Go to Home / Scan
            </button>
            <button 
              onClick={() => {
                setCurrentView('navigation'); 
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }} 
              style={{ padding: '8px 16px', cursor: 'pointer', minWidth:'100px' }}
              >
              ← Back to Navigation
            </button>
          </div>
      </div>

      <div style={{ textAlign: 'center', padding: '50px 0 0 200px', color: 'white' }}>
        <h1>Metadata Inspector</h1>
        <p>Detailed analysis for the selected image</p>
      </div>

      {!selectedImage ? (
        <div style={{ marginTop: '40px', color: '#888' }}>
          <p>No image selected for inspection.</p>
          <button
            onClick={() => setCurrentView('navigation')}
            style={{ marginTop: '10px', padding: '8px 16px', cursor: 'pointer' }}
          >
            Return to Navigation
          </button>
        </div>
      ) : (
        <>
          {/* Warnings */}
          <section style={{ margin: '30px 0 0 200px' }}>
            <h2
              style={{
                borderBottom: `2px solid ${(selectedImage.location || hasSensitiveMetadata) ? '#ffa94d' : '#51cf66'}`,
                paddingBottom: '8px',
                color: (selectedImage.location || hasSensitiveMetadata) ? '#ffa94d' : '#51cf66',
              }}
            >
              {(selectedImage.location || hasSensitiveMetadata)
                ? '⚠️ Privacy Risk Summary'
                : '✓ No Sensitive Metadata Detected'}
            </h2>

            <div
              style={{
                border: `1px solid ${(selectedImage.location || hasSensitiveMetadata) ? '#ffa94d' : '#51cf66'}`,
                borderRadius: '8px',
                padding: '20px',
                background: (selectedImage.location || hasSensitiveMetadata) ? '#2d1f13' : '#142918',
              }}
            >
              <h3 style={{ margin: '0 0 10px 0' }}>{selectedImage.originalName}</h3>

              {customWarnings.length > 0 && (
                <div style={{ marginTop: '15px', color: '#ffc078' }}>
                  <strong>⚠️ Custom Watchlist Metadata Detected</strong>
                  <p>
                    This image contains custom metadata fields from your watchlist.
                  </p>
                  <ul>
                    {customWarnings.map(({ label, value }) => (
                      <li key={label}>
                        {label}: {value}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedImage.location && selectedImage.location.latitude && (
                <div style={{ marginTop: '15px', color: '#ffc078' }}>
                <strong>⚠️ Location Metadata Detected</strong>
                <p style={{margin: '0 0 10px 0' }}>
                  GPS Location: Latitude {selectedImage.location.latitude}, Longitude {selectedImage.location.longitude}
                  {/* TODO: openstreetmap API to display location?
                  it may be a bad idea to give out location data
                  along with an IP address... */}
                </p>
                </div>
              )}
              {/* FIXME: duplicate.
              {selectedImage.metadata && (selectedImage.metadata.make || selectedImage.metadata.model) ? (
                <p style={{ color: '#ffc078', margin: '0 0 10px 0' }}>
                  Camera Make: {selectedImage.metadata.make || 'Unknown Make'}
                  <br />
                  Camera Model: {selectedImage.metadata.model || 'Unknown Model'}
                </p>
              ) : null}

              // FIXME: needs formatting. 
              {selectedImage.metadata && (selectedImage.metadata.dateTimeOriginal || selectedImage.metadata.fileCreateDate) ? (
                <p style={{ color: '#ffc078', margin: '0 0 10px 0' }}>
                  Original Date/Time: {selectedImage.metadata.dateTimeOriginal || selectedImage.metadata.fileCreateDate}
                </p>
              ) : null} */}

              {timestampWarnings.length > 0 && (
                <div style={{ marginTop: '15px', color: '#ffc078' }}>
                  <strong>⚠️ Timestamp Metadata Detected</strong>
                  <p>
                    This image contains date or time information that
                    could reveal when the photo was taken or modified.
                  </p>
                  <ul>
                    {timestampWarnings.map((field) => (
                      <li key={field}>
                        {field}: {String(metadata[field]?.rawValue ?? '')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {deviceWarnings.length > 0 && (
                <div style={{ marginTop: '15px', color: '#ffc078' }}>
                  <strong>⚠️ Device Information Detected</strong>
                  <p>
                    This image contains device information that
                    could reveal the camera or software used.
                  </p>
                  <ul>
                    {deviceWarnings.map((field) => (
                      <li key={field}>
                        {field}: {String(metadata[field])}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {identityWarnings.length > 0 && (
                <div style={{ marginTop: '15px', color: '#ffc078' }}>
                  <strong>⚠️ Personal Identity Metadata Detected</strong>
                  <p>
                    This image contains information that may reveal
                    the photographer's identity or ownership details.
                  </p>
                  <ul>
                    {identityWarnings.map((field) => (
                      <li key={field}>
                        {field}: {String(metadata[field])}
                      </li>
                    ))}
                  </ul>
                </div>
              )}


              <small style={{ color: '#aaa' }}>
                Uploaded: {new Date(selectedImage.createdAt).toLocaleString()} | Size: {(selectedImage.fileSize / 1024).toFixed(1)} KB
              </small>
            </div>
          </section>
          <section style={{ margin: '30px 0 0 200px' }}>
  <h2>Selective Metadata Removal</h2>

  <p style={{ color: '#aaa' }}>
    Select the metadata you want to remove from this image.
  </p>

  <div style={{
    border: '1px solid #555',
    borderRadius: '8px',
    padding: '20px',
    background: '#1e1e1e',
    textAlign: 'left'
  }}>
    {REMOVABLE_FIELDS.filter(
      field => metadata[field] != null && metadata[field] !== ''
    ).map(field => (
      <label
        key={field}
        style={{
          display: 'block',
          marginBottom: '10px',
          cursor: 'pointer'
        }}
      >
        <input
          type="checkbox"
          checked={selectedFields.includes(field)}
          disabled={removing}
          onChange={() => toggleField(field)}
          style={{ marginRight: '10px' }}
        />
        {field}
      </label>
    ))}

    {!REMOVABLE_FIELDS.some(
      field => metadata[field] != null && metadata[field] !== ''
    ) && (
      <p>No supported removable metadata found.</p>
    )}

    <button
      onClick={removeSelectedMetadata}
      disabled={removing || selectedFields.length === 0}
      style={{ marginTop: '15px', padding: '10px 16px' }}
    >
      {removing
        ? 'Removing...'
        : `Remove Selected Metadata (${selectedFields.length})`}
    </button>

    {message && (
      <p style={{ color: '#51cf66' }}>{message}</p>
    )}

    {error && (
      <p style={{ color: '#ff6b6b' }}>{error}</p>
    )}
  </div>
</section>
          {/* Full Metadata */}
          <section style={{ margin: '50px 0 0 200px' }}>
            <h2 style={{ borderBottom: '2px solid #555', paddingBottom: '8px' }}>
              Detailed Metadata List
            </h2>
            <p style={{ color: '#888' }}>All scanned metadata tags in file:</p>

            <div
              style={{
                border: '1px solid #333',
                borderRadius: '8px',
                padding: '20px',
                background: '#1e1e1e',
                marginTop: '15px',
                textAlign: 'left',
              }}
            >
              <h3 style={{ textAlign: 'center', margin: '0 0 10px 0', color: '#74c0fc' }}>{selectedImage.originalName}</h3>

              {/* Formatted JSON view of extracted EXIF metadata */}
              <div
                style={{
                  background: '#111',
                  padding: '15px',
                  borderRadius: '6px',
                  maxHeight: '400px',
                  overflowY: 'auto',
                  fontSize: '13px',
                  fontFamily: 'monospace',
                  color: '#adb5bd',
                }}
              >
                <pre style={{ margin: 0 }}>{JSON.stringify(selectedImage.metadata || {}, null, 2)}</pre>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}