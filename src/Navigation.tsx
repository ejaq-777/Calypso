import { useEffect, useState } from 'react';
import { type PageProps, type ImageRecord } from './types';
import { useImageCount } from './useImageCount';

export default function Navigation({ setCurrentView, warningsOnly, setWarningsOnly, setSelectedImage, customFields, setCustomFields, }: PageProps) {
    const [images, setImages] = useState<ImageRecord[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [clearingCustomFromAll, setClearingCustomFromAll] = useState(false);
    const [strippingAllFromFiles, setStrippingAllFromFiles] = useState(false);

    // Total images in MongoDB
    const { count, loading: countLoading, refreshCount } = useImageCount(warningsOnly, customFields);

    // MongoDB 10 images list
    const [skip, setSkip] = useState<number>(0);
    const limit = 10;

    // Fetch images whenever 'warningsOnly' or 'skip' changes
    useEffect(() => {
    setLoading(true);
    fetch(`/api/images?warningsOnly=${warningsOnly}&limit=${limit}&skip=${skip}`)
        .then((res) => {
            if (!res.ok) throw new Error('Failed to fetch image records.');
            return res.json();
        })
        .then((data) => {
            setImages(data);
            setLoading(false);
        })
        .catch((err) => {
            console.error(err);
            setError('Could not load image metadata.');
            setLoading(false);
        });
    }, [warningsOnly, skip, customFields]);

    const DEFAULT_WATCHLIST_FIELDS = [
        'DateTime', 'DateTimeOriginal', 'DateTimeDigitized',
        'CreateDate', 'ModifyDate', 'DateTimeCreated',
        'Make', 'Model', 'Software', 'LensModel',
        'BodySerialNumber', 'SerialNumber',
        'Artist', 'Copyright', 'OwnerName',
        'CameraOwnerName', 'UserComment',
    ];

    const hasFieldValue = (meta: Record<string, any> | undefined, fieldName: string): boolean => {
        if (!meta) return false;
        const matchedKey = Object.keys(meta).find(
            (k) => k.toLowerCase() === fieldName.trim().toLowerCase()
        );
        if (!matchedKey) return false;
        const val = meta[matchedKey];
        if (val === undefined || val === null || val === '') return false;
        if (typeof val === 'object' && 'rawValue' in val) {
            return val.rawValue !== undefined && val.rawValue !== null && val.rawValue !== '';
        }
        return true;
    };

    // CUSTOM WARNING FIELDS
    const [newFieldInput, setNewFieldInput] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    const saveCustomFieldsToDb = async (updatedList: string[]) => {
        setIsSaving(true);
        try {
        const res = await fetch(`/api/settings/warnings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customFields: updatedList }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (Array.isArray(data.customFields)) {
            setCustomFields(data.customFields);
        }
        } catch (err) {
        console.error('Failed to save custom warning fields:', err);
        } finally {
        setIsSaving(false);
        }
    };

    const handleAddField = async () => {
        const trimmed = newFieldInput.trim();
        if (!trimmed) return;
        if (customFields.some((f) => f.toLowerCase() === trimmed.toLowerCase())) {
        setNewFieldInput('');
        return;
        }
        setNewFieldInput('');
        await saveCustomFieldsToDb([...customFields, trimmed]);
    };

    const handleRemoveField = async (target: string) => {
        await saveCustomFieldsToDb(customFields.filter((f) => f !== target));
    };

    const handleClearCustomTags = async () => {
            if (customFields.length === 0 || isSaving || clearingCustomFromAll) return;
            await saveCustomFieldsToDb([]);
    };

    const handleRemoveCustomTagsFromAllFiles = async () => {
        if (customFields.length === 0 || clearingCustomFromAll) return;

        const confirmed = window.confirm(
            `Remove custom watchlisted metadata (${customFields.join(', ')}) from all stored images?`
        );
        if (!confirmed) return;

        setClearingCustomFromAll(true);
        setError(null);

        try {
            const res = await fetch('/api/images/metadata/clear-custom', {
            method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
            throw new Error(data.error || 'Failed to remove custom metadata from all files.');
            }

            const listRes = await fetch(
            `/api/images?warningsOnly=${warningsOnly}&limit=${limit}&skip=${skip}`
            );
            if (listRes.ok) {
            const updatedImages = await listRes.json();
            setImages(updatedImages);
            }
            await refreshCount();
        } catch (err) {
            console.error(err);
            setError(
            err instanceof Error
                ? err.message
                : 'Failed to remove custom metadata from all files.'
            );
        } finally {
            setClearingCustomFromAll(false);
        }
    };

    const handleStripDetectedMetadataFromAllFiles = async () => {
        if (strippingAllFromFiles || clearingCustomFromAll || isSaving) return;

        const confirmed = window.confirm(
            'Strip detected metadata from ALL stored images? This modifies stored image files in the database.'
        );
        if (!confirmed) return;

        setStrippingAllFromFiles(true);
        setError(null);

        try {
            const res = await fetch('/api/images/metadata/strip-all', {
            method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
            throw new Error(data.error || 'Failed to strip metadata from all files.');
            }

            const listRes = await fetch(
            `/api/images?warningsOnly=${warningsOnly}&limit=${limit}&skip=${skip}`
            );
            if (listRes.ok) {
            const updatedImages = await listRes.json();
            setImages(updatedImages);
            }
            await refreshCount();
        } catch (err) {
            console.error(err);
            setError(
            err instanceof Error
                ? err.message
                : 'Failed to strip metadata from all files.'
            );
        } finally {
            setStrippingAllFromFiles(false);
        }
    }; 

    useEffect(() => {
        if (!countLoading && count > 0 && skip >= count) {
            const lastPageSkip = Math.floor((count - 1) / limit) * limit;
            setSkip(lastPageSkip);
        } else if (!countLoading && count === 0 && skip !== 0) {
            setSkip(0);
        }
    }, [count, countLoading, skip, limit]);

    return (
        <div>
            <div style={{ position: 'fixed' }}>
                <img src="./src/assets/calypsoLogo.svg" width="160" height="160" />
                <p>Metadata Privacy</p>
                <p>Manager</p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxWidth: '160px', margin: '20px auto' }}>
                    <button onClick={() => {
                        setCurrentView('App'); 
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }} 
                    style={{ padding: '8px 16px', cursor: 'pointer' }}
                    >
                        Go to Home / Scan
                    </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxWidth: '160px', textAlign: 'left', margin: '50px 0', border: '1px solid #555' }}>
                    <fieldset style={{ border: 'none' }}>
                        <legend style={{ color: '#ccc'}}>Filter Options</legend>
                        <label style={{ display: 'flex', alignItems: 'flex-start', cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={warningsOnly}
                                onChange={(e) => {
                                    setWarningsOnly(e.target.checked);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                style={{ flexShrink: '0', margin: '8px 8px 0 8px', cursor: 'pointer' }}
                            />
                            <span>
                                Display only warnings
                            </span>
                        </label>
                    </fieldset>
                </div>

                {/* 10 items per page */}
                    <div style={{ display: 'flex', flexDirection:'column', gap: '15px', alignItems: 'center', position: 'fixed', marginLeft: '20px', bottom: '60px' }}>
                        <button
                        onClick={() => setSkip((prev) => Math.max(prev - limit, 0))}
                        disabled={skip === 0 || loading}
                        style={{
                            padding: '8px 16px',
                            cursor: skip === 0 ? 'not-allowed' : 'pointer',
                            background: skip === 0 ? '#222' : '#333',
                            color: skip === 0 ? '#666' : '#fff',
                            border: '1px solid #555',
                            borderRadius: '4px',
                        }}
                        >
                        ← Previous 10
                        </button>

                        <span style={{ color: '#aaa' }}>
                        Files {skip + 1} - {skip + images.length} / {countLoading ? '...' : count}
                        </span>

                        <button
                        onClick={() => setSkip((prev) => prev + limit)}
                        disabled={images.length < limit || loading}
                        style={{
                            padding: '8px 26px',
                            cursor: images.length < limit ? 'not-allowed' : 'pointer',
                            background: images.length < limit ? '#222' : '#333',
                            color: images.length < limit ? '#666' : '#fff',
                            border: '1px solid #555',
                            borderRadius: '4px',
                        }}
                        >
                        Next 10 →
                        </button>
                    </div>
            </div>
            
            <div style={{ textAlign: 'center', padding: '50px 0 0 200px', color: 'white' }}>

                <h1>Navigation</h1>

                <p>Select a file to inspect:</p>

                <section style={{
                    //marginRight: '200px',
                    marginTop: '40px',
                    textAlign: 'center'
                }}>
                    <h2>JPEG Scan Results</h2>
                    
                </section>

                <button
                    type="button"
                    onClick={handleStripDetectedMetadataFromAllFiles}
                    disabled={
                        strippingAllFromFiles ||
                        clearingCustomFromAll ||
                        isSaving ||
                        loading ||
                        count === 0
                    }
                    style={{ padding: '8px 14px', 
                            cursor: 'pointer',
                            borderRadius: '8px',
                            backgroundColor: '#850000',
                            position: 'relative', 
                            float: 'right',
                            marginRight: '20px',
                            marginTop: '-14px'}}
                >
                    {strippingAllFromFiles
                        ? 'Stripping ALL Detected Metadata...'
                        : 'Strip Detected Metadata From ALL Files'}
                </button>

                <section
                    style={{
                    marginTop: '30px',
                    padding: '20px',
                    border: '1px solid #333',
                    borderRadius: '8px',
                    background: '#1e1e1e',
                    textAlign: 'left',
                    }}
                >
                    <div style={{display: 'flex', flexDirection: 'row', justifyContent: 'space-between' }}>
                        <h3 style={{ marginTop: 0}}>Customize Metadata Warnings</h3>
                        <button
                            type="button"
                            onClick={handleRemoveCustomTagsFromAllFiles}
                            disabled={customFields.length === 0 || clearingCustomFromAll || isSaving}
                            style={{ padding: '8px 14px', cursor: 'pointer', borderRadius: '8px', border: '1px solid #444', height:'40px' }}
                        >
                        {clearingCustomFromAll
                            ? 'Removing Custom Tags From ALL Files...'
                            : 'Remove Custom Tags From ALL Files'}
                        </button>
                    </div>
                    <p style={{ color: '#aaa', fontSize: '14px' }}>
                    Add metadata tags to flag during inspection (e.g., <code>GPSLatitude</code>, <code>LensSerialNumber</code>, <code>Artist</code>).
                    </p>

                    <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
                    <input
                        type="text"
                        value={newFieldInput}
                        placeholder="Enter metadata tag..."
                        onChange={(e) => setNewFieldInput(e.target.value)}
                        onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddField();
                        }
                        }}
                        style={{
                        flex: 1,
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #444',
                        background: '#111',
                        color: 'white',
                        }}
                    />
                    <button
                        type="button"
                        onClick={handleAddField}
                        disabled={isSaving}
                        style={{ padding: '8px 16px', cursor: 'pointer' }}
                    >
                        {isSaving ? 'Saving...' : 'Add'}
                    </button>
                    </div>

                    {customFields.length === 0 ? (
                    <p style={{ color: '#777', fontSize: '13px', margin: 0 }}>
                        No custom metadata warnings configured yet.
                    </p>
                    ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {customFields.map((field) => (
                        <span
                            key={field}
                            style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '4px 10px',
                            borderRadius: '16px',
                            background: '#2d1f13',
                            border: '1px solid #ffa94d',
                            color: '#ffc078',
                            fontSize: '13px',
                            }}
                        >
                            {field}
                            <button
                            type="button"
                            onClick={() => handleRemoveField(field)}
                            disabled={isSaving}
                            aria-label={`Remove ${field}`}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#ffc078',
                                cursor: 'pointer',
                                padding: 0,
                                fontWeight: 'bold',
                            }}
                            >
                            ×
                            </button>
                        </span>
                        ))}
                    </div>
                    )}

                    <button
                        type="button"
                        onClick={handleClearCustomTags}
                        disabled={customFields.length === 0 || isSaving || clearingCustomFromAll}
                        style={{ padding: '8px 14px', cursor: 'pointer', float: 'right', position: 'relative', top: '20px' }}
                    >
                        Clear Custom Tags
                    </button>
                </section>
                
                <section style={{
                    marginRight: '200px',
                    marginTop: '20px',
                    textAlign: 'left'
                }}>
                    
                    <p>Showing recent files stored in database:</p>

                    {loading && <p>Loading scan results...</p>}
                    {error && <p style={{ color: '#ff6b6b' }}>{error}</p>}

                    {!loading && !error && images.length === 0 && (
                        <p>No images found in database. Try dropping an image on the upload page first or removing filters!</p>
                    )}

                    <div style={{ display: 'grid', gap: '15px', marginTop: '20px' }}>
                        {images.map((img) => {
                        const hasLocation = img.location; //&& img.location.latitude && img.location.longitude;
                        const hasCameraInfo = img.metadata && (img.metadata.make || img.metadata.model);
                        // hasWarnings check expands as we get through more metadata fields
                        const hasWarnings = hasLocation || hasCameraInfo;
                        const hasSecondaryWarnings = DEFAULT_WATCHLIST_FIELDS.some((field) => hasFieldValue(img.metadata, field));
                            //img.metadata && (img.metadata.dateTimeOriginal || img.metadata.fileCreateDate);
                        const hasCustomMatch = customFields.some((field) => hasFieldValue(img.metadata, field));
                        return (
                            <div
                                key={img._id}
                                style={{
                                    border: '1px solid #333',
                                    borderRadius: '8px',
                                    padding: '20px',
                                    background: '#2d2d2d',
                                }}
                                >

                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <h3 style={{ margin: '0 0 10px 0' }}>{img.originalName}</h3>

                                    <button
                                        onClick={() => {
                                            setSelectedImage(img);
                                            setCurrentView('warnings');
                                            window.scrollTo({ top: 0, behavior: 'smooth' });
                                        }}
                                        style={{ padding: '8px 16px', cursor: 'pointer', background: '#5e5e5e', color: '#fff', border: 'none', borderRadius: '4px' }}
                                        >
                                        Inspect Image
                                    </button>
                                </div>
                                
                                {hasCustomMatch ? (
                                    <p style={{ color: '#ffa94d', margin: '0 0 10px 0' }}>
                                    ⚠️ Custom watchlist metadata detected
                                    </p>
                                ) : null}
                                
                                {hasWarnings ? (
                                    <p style={{ color: '#f36565', margin: '0 0 10px 0' }}>
                                    Warning: Potential sensitive metadata detected
                                    </p>
                                ) : null}

                                {hasSecondaryWarnings ? (
                                    <p style={{ color: '#fffc4d', margin: '0 0 10px 0' }}>
                                    Secondary metadata detected
                                    </p>
                                ) : null}

                                {!hasWarnings && !hasSecondaryWarnings && !hasCustomMatch ? (
                                    <p style={{ color: '#51cf66', margin: '0 0 10px 0' }}>
                                    ✓ No sensitive metadata detected
                                    </p>
                                ) : null}

                                <small style={{ color: '#888' }}>
                                    Uploaded: {new Date(img.createdAt).toLocaleString()} | Size: {(img.fileSize / 1024).toFixed(1)} KB
                                </small>
                            </div>
                        );
                        })}
                    </div>

                    {/* <p>Sample results for demonstration purposes.</p>

                    <div style={{
                        border: '1px solid #555',
                        borderRadius: '8px',
                        padding: '20px',
                        marginBottom: '15px'
                    }}>
                        <h3>beach_photo.jpg</h3>
                        <p style={{ color: '#ff9800' }}>
                            Warning: Potential location metadata detected
                        </p>
                        <button
                            type="button"
                            onClick={() => setCurrentView('warnings')}
                            style={{ marginTop: '12px' }}
                        >
                            View Sample Warnings
                        </button>
                    </div>

                    <div style={{
                        border: '1px solid #555',
                        borderRadius: '8px',
                        padding: '20px',
                        marginBottom: '15px'
                    }}>
                        <h3>family_portrait.jpg</h3>
                        <p style={{ color: '#4caf50' }}>
                            No sensitive metadata detected (sample)
                        </p>
                    </div>

                    <div style={{
                        border: '1px solid #555',
                        borderRadius: '8px',
                        padding: '20px',
                        marginBottom: '15px'
                    }}>
                        <h3>camera_test.jpg</h3>
                        <p style={{ color: '#ff9800' }}>
                            Warning: Device information may be exposed
                        </p>
                        <button
                            type="button"
                            onClick={() => setCurrentView('warnings')}
                            style={{ marginTop: '12px' }}
                        >
                            View Sample Warnings
                        </button>
                    </div> */}
                </section>
            </div>
        </div>
    );
}