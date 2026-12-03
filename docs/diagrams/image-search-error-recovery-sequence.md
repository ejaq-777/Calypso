# Image Search and Filtering (Error and Recovery Sequence)

```mermaid
sequenceDiagram
    actor User
    participant UI as Navigation (React)
    participant API as Express image routes
    participant S as Image search service
    participant DB as MongoDB
    User->>UI: Search or change filters
    UI->>API: Request matching list and count
    API->>S: parseImageSearch(query)
    alt Invalid query
        S-->>API: InvalidImageSearch
        API-->>UI: HTTP 400
        UI-->>User: Error message and Retry
    else Valid query
        API->>DB: Query matching records
        alt Database or request failure
            DB-->>API: Error
            API-->>UI: HTTP 500
            UI->>UI: Clear stale results and count
            UI-->>User: Error message and Retry
        else Zero matches
            DB-->>API: Empty list or zero count
            API-->>UI: HTTP 200
            UI-->>User: No matching images, reset available
        else Search changes during request
            User->>UI: Change criteria again
            UI->>UI: Abort previous request, reset offset
            UI->>API: Request updated criteria
            Note over UI: Ignore cancelled responses
        end
    end
    opt Retry or reset
        User->>UI: Retry or reset search and filters
        UI->>API: Fetch again using current criteria
    end
```

Source: query validation in `src/server/services/imageSearch.ts`, route error handlers and the abortable UI effect in `src/Navigation.tsx`. Empty results are a valid outcome, not an exception. A stale page offset is clamped to the last valid page if the count decreases.
