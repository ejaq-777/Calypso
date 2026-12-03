import { useEffect, useState } from 'react';
import './Navigation.css';
import { type PageProps, type ImageRecord } from './types';
import { imageSearchParams, type PrivacyFilter, type SizeFilter, type ImageSort } from './imageSearch';

export default function Navigation({ setCurrentView, warningsOnly, setWarningsOnly, setSelectedImage, customFields, setCustomFields, }: PageProps) {
    const [images, setImages] = useState<ImageRecord[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const [clearingCustomFromAll, setClearingCustomFromAll] = useState(false);
    const [strippingAllFromFiles, setStrippingAllFromFiles] = useState(false);
    const [batchError, setBatchError] = useState<string | null>(null);
    const [count, setCount] = useState(0);
    const [search, setSearch] = useState('');
    const [clearOnly, setClearOnly] = useState(false);
    const [size, setSize] = useState<SizeFilter>('all');
    const [sort, setSort] = useState<ImageSort>('newest');
    const [retry, setRetry] = useState(0);
    const privacy: PrivacyFilter = warningsOnly ? 'warnings' : clearOnly ? 'clear' : 'all';
    const [skip, setSkip] = useState(0);
    const limit = 10;

    const resetFilters = () => {
        setSearch('');
        setWarningsOnly(false);
        setClearOnly(false);
        setSize('all');
        setSort('newest');
        setSkip(0);
        setRetry((n) => n + 1);
    };

    // Both endpoints receive the same criteria. Cancel outdated requests.
    useEffect(() => {
        if (clearingCustomFromAll || strippingAllFromFiles) {
            setLoading(true);
            return;
        }
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        const params = imageSearchParams({ search, privacy, size, sort });
        const pageParams = new URLSearchParams(params);
        pageParams.set('limit', String(limit));
        pageParams.set('skip', String(skip));
        const timer = window.setTimeout(async () => {
            try {
                const [listRes, countRes] = await Promise.all([
                    fetch(`/api/images?${pageParams}`, { signal: controller.signal }),
                    fetch(`/api/images/count?${params}`, { signal: controller.signal }),
                ]);
                if (!listRes.ok || !countRes.ok) throw new Error('Failed to load search results.');
                const [list, totals] = await Promise.all([listRes.json(), countRes.json()]);
                if (controller.signal.aborted) return;
                if (skip > 0 && skip >= totals.count) {
                    setSkip(Math.max(0, Math.floor((totals.count - 1) / limit) * limit));
                    return;
                }
                setImages(list);
                setCount(totals.count);
                setLoading(false);
            } catch (err) {
                if (controller.signal.aborted) return;
                console.error(err);
                setImages([]);
                setCount(0);
                setError('Could not load image metadata. Please try again.');
                setLoading(false);
            }
        }, 200);
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [search, privacy, size, sort, skip, customFields, retry, clearingCustomFromAll, strippingAllFromFiles]);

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
        if (!trimmed || isSaving || clearingCustomFromAll || strippingAllFromFiles) return;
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
            if (customFields.length === 0 || isSaving || clearingCustomFromAll || strippingAllFromFiles) return;
            await saveCustomFieldsToDb([]);
    };

    const handleRemoveCustomTagsFromAllFiles = async () => {
        if (customFields.length === 0 || clearingCustomFromAll || strippingAllFromFiles || isSaving) return;

        const confirmed = window.confirm(
            `Remove custom watchlisted metadata (${customFields.join(', ')}) from all stored images? Search filters do not limit this operation.`
        );
        if (!confirmed) return;

        setClearingCustomFromAll(true);
        setBatchError(null);

        try {
            const res = await fetch('/api/images/metadata/clear-custom', {
            method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
            throw new Error(data.error || 'Failed to remove custom metadata from all files.');
            }

            // The search effect refreshes both list and count when the operation finishes.
        } catch (err) {
            console.error(err);
            setBatchError(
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
            'Strip detected metadata from ALL stored images? This modifies stored image files in the database regardless of search filters.'
        );
        if (!confirmed) return;

        setStrippingAllFromFiles(true);
        setBatchError(null);

        try {
            const res = await fetch('/api/images/metadata/strip-all', {
            method: 'POST',
            });
            const data = await res.json();
            if (!res.ok) {
            throw new Error(data.error || 'Failed to strip metadata from all files.');
            }

            // The search effect refreshes both list and count when the operation finishes.
        } catch (err) {
            console.error(err);
            setBatchError(
            err instanceof Error
                ? err.message
                : 'Failed to strip metadata from all files.'
            );
        } finally {
            setStrippingAllFromFiles(false);
        }
    }; 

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

                {/* 10 items per page */}
                    <div style={{ display: 'flex', flexDirection:'column', gap: '15px', alignItems: 'center', position: 'fixed', marginLeft: '20px', bottom: '60px' }}>
                        <button
                        onClick={() => setSkip((prev) => Math.max(prev - limit, 0))}
                        disabled={skip === 0 || loading || !!error}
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
                        {loading ? 'Loading...' : error ? 'Results unavailable' : count === 0 ? 'Files 0 - 0 / 0' : `Files ${skip + 1} - ${skip + images.length} / ${count}`}
                        </span>

                        <button
                        onClick={() => setSkip((prev) => prev + limit)}
                        disabled={skip + images.length >= count || loading || !!error}
                        style={{
                            padding: '8px 26px',
                            cursor: skip + images.length >= count ? 'not-allowed' : 'pointer',
                            background: skip + images.length >= count ? '#222' : '#333',
                            color: skip + images.length >= count ? '#666' : '#fff',
                            border: '1px solid #555',
                            borderRadius: '4px',
                        }}
                        >
                        Next 10 →
                        </button>
                    </div>
            </div>
            
            <div className="navigation-content">

                <h1>Navigation</h1>

                <p>Select a file to inspect:</p>

                <section style={{
                    //marginRight: '200px',
                    marginTop: '40px',
                    textAlign: 'center'
                }}>
                    <h2>JPEG Scan Results</h2>
                    
                </section>

                <section aria-label="Search and filter images" className="navigation-panel navigation-search-panel">
                    <div className="navigation-search-header">
                        <h3>Search and filter images</h3>
                        <button type="button" onClick={resetFilters} className="navigation-reset-button">
                            Reset search and filters
                        </button>
                    </div>

                    <div className="navigation-search-controls">
                        <label className="navigation-search-field">
                            <span>Filename search</span>
                            <input
                                type="search"
                                maxLength={255}
                                placeholder="Search by filename..."
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setSkip(0); }}
                            />
                        </label>

                        <div className="navigation-filter-grid">
                            <label className="navigation-filter-field">
                                <span>Privacy status</span>
                                <select
                                    value={privacy}
                                    onChange={(e) => {
                                        setWarningsOnly(e.target.value === 'warnings');
                                        setClearOnly(e.target.value === 'clear');
                                        setSkip(0);
                                    }}
                                >
                                    <option value="all">All images</option>
                                    <option value="warnings">Warnings detected</option>
                                    <option value="clear">No matching warnings</option>
                                </select>
                            </label>

                            <label className="navigation-filter-field">
                                <span>File size</span>
                                <select
                                    value={size}
                                    onChange={(e) => { setSize(e.target.value as SizeFilter); setSkip(0); }}
                                >
                                    <option value="all">All sizes</option>
                                    <option value="small">Under 1 MiB</option>
                                    <option value="medium">1 to under 3 MiB</option>
                                    <option value="large">3 MiB and above</option>
                                </select>
                            </label>

                            <label className="navigation-filter-field">
                                <span>Sort by</span>
                                <select
                                    value={sort}
                                    onChange={(e) => { setSort(e.target.value as ImageSort); setSkip(0); }}
                                >
                                    <option value="newest">Newest first</option>
                                    <option value="oldest">Oldest first</option>
                                    <option value="name">Filename A–Z</option>
                                    <option value="largest">Largest first</option>
                                    <option value="smallest">Smallest first</option>
                                </select>
                            </label>
                        </div>
                    </div>
                </section>

                <details className="navigation-panel navigation-collapsible">
                    <summary className="navigation-summary">
                        <span>Customize Metadata Warnings</span>
                        <span className="navigation-summary-meta">
                            {customFields.length === 0
                                ? ' (None configured)'
                                : ` (${customFields.length} custom ${customFields.length === 1 ? 'tag' : 'tags'})`}
                        </span>
                    </summary>
                    <div className="navigation-collapsible-body">
                        <p style={{ color: '#aaa', fontSize: '14px' }}>
                            Add metadata tag names (not filenames) to flag during inspection (e.g., <code>GPSLatitude</code>, <code>LensSerialNumber</code>, <code>Artist</code>).
                        </p>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', margin: '12px 0' }}>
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
                                    flex: '1 1 180px',
                                    minWidth: 0,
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
                                disabled={isSaving || clearingCustomFromAll || strippingAllFromFiles}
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
                                            disabled={isSaving || clearingCustomFromAll || strippingAllFromFiles}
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

                        <div className="navigation-panel-actions">
                            <button
                                type="button"
                                onClick={handleClearCustomTags}
                                disabled={customFields.length === 0 || isSaving || clearingCustomFromAll || strippingAllFromFiles}
                                style={{ padding: '8px 14px', cursor: 'pointer' }}
                            >
                                Clear Custom Tags
                            </button>
                        </div>
                    </div>
                </details>

                <details className="navigation-panel navigation-batch-panel navigation-collapsible">
                    <summary className="navigation-summary">
                        <span>Batch metadata actions</span>
                    </summary>
                    <div className="navigation-collapsible-body">
                        <p className="navigation-batch-note">These actions modify all stored images, including images hidden by search filters.</p>
                        <div className="navigation-batch-buttons">
                            <button
                                type="button"
                                onClick={handleStripDetectedMetadataFromAllFiles}
                                disabled={strippingAllFromFiles || clearingCustomFromAll || isSaving || loading}
                                className="navigation-danger-button"
                            >
                                {strippingAllFromFiles
                                    ? 'Stripping ALL Detected Metadata...'
                                    : 'Strip Detected Metadata From ALL Files'}
                            </button>
                            <button
                                type="button"
                                onClick={handleRemoveCustomTagsFromAllFiles}
                                disabled={customFields.length === 0 || clearingCustomFromAll || strippingAllFromFiles || isSaving}
                                className="navigation-danger-button"
                            >
                                {clearingCustomFromAll
                                    ? 'Removing Custom Tags From ALL Files...'
                                    : 'Remove Custom Tags From ALL Files'}
                            </button>
                        </div>
                        {batchError && <p role="alert" style={{ color: '#ff6b6b' }}>{batchError} <button type="button" onClick={() => setBatchError(null)}>Dismiss</button></p>}
                    </div>
                </details>

                <section className="navigation-results" aria-label="Matching images">
                    <p role="status">{loading ? 'Loading scan results...' : error ? 'Results unavailable' : `${count} matching ${count === 1 ? 'image' : 'images'} in database`}</p>
                    {error && <p role="alert" style={{ color: '#ff6b6b' }}>{error} <button type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></p>}
                    {!loading && !error && images.length === 0 && (
                        <p className="navigation-empty">No matching images. Try another filename, reset the filters, or upload a JPEG on the Home page.</p>
                    )}

                    <div style={{ display: 'grid', gap: '15px', marginTop: '20px' }}>
                        {!loading && !error && images.map((img) => {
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

                                <div className="navigation-result-heading">
                                    <h3>{img.originalName}</h3>
                                    <div style={{ display: 'flex', gap: '16px'}}>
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
                                        <button
                                            onClick={() => {
                                                const url = '/api/images/file/' + img._id + '?download=true';
                                                const link = document.createElement('a');
                                                link.href = url;
                                                link.download = img.originalName;
                                                document.body.appendChild(link);
                                                link.click();
                                                document.body.removeChild(link);
                                            }}
                                            style={{padding: '8px 16px', cursor: 'pointer', background: '#5e5e5e', color: '#fff', border: 'none', borderRadius: '4px' }}
                                            >
                                            Download
                                        </button>
                                    </div>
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