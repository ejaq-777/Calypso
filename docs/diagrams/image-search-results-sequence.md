# Image Search and Filtering — Successful Results Sequence

```mermaid
sequenceDiagram
    actor User
    participant UI as Navigation (React)
    participant API as Express image routes
    participant S as Image search service
    participant W as WarningConfigModel
    participant DB as ImageModel / MongoDB
    User->>UI: Enter filename or change a filter
    UI->>UI: Reset offset to 0; debounce 200 ms
    par List request
        UI->>API: GET /api/images with criteria, limit, skip
        API->>S: parseImageSearch(query)
        opt Privacy filter active
            API->>W: findOne(default)
            W-->>API: Custom warning tags
        end
        API->>S: buildImageSearchFilter(options, warningFilter)
        API->>S: imageSearchSort(sort)
        API->>DB: find(filter), sort, skip, limit
        DB-->>API: Matching page without binary data
        API-->>UI: HTTP 200, image records
    and Count request
        UI->>API: GET /api/images/count with same criteria
        API->>S: parseImageSearch(query)
        opt Privacy filter active
            API->>W: findOne(default)
            W-->>API: Custom warning tags
        end
        API->>S: buildImageSearchFilter(options, warningFilter)
        API->>DB: countDocuments(filter)
        DB-->>API: Matching count
        API-->>UI: HTTP 200, count
    end
    UI->>UI: Apply paired responses if request is current
    UI-->>User: Display matching records, count and pagination
    opt Existing all-files metadata action completes
        Note over UI,API: Batch action applies to all files, not filtered results
        UI->>UI: Resume search effect with current criteria
        UI->>API: Refresh matching list and count
    end
```

Source: `Navigation.tsx` effect, Express list/count handlers, image search service. Changing sort or filters restarts from the first page. Next/Previous changes the offset and repeats the same query.
