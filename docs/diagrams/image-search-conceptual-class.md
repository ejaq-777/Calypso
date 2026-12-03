# Image Search and Filtering (Conceptual Class Diagram)

Problem-domain view: a user locates stored JPEG images by filename, privacy warning status and file size, and chooses an ordering. Matching records are grouped into pages. This model is independent of React and MongoDB.

```mermaid
classDiagram
    class User
    class ImageSearch {
        filenameText
        privacyStatus
        sizeRange
        sortOrder
    }
    class StoredImage {
        filename
        fileSize
        uploadDate
        metadata
    }
    class WarningPreferences {
        customWarningTags
    }
    class ResultPage {
        offset
        pageSize
        totalMatches
    }
    User "1" --> "0..*" ImageSearch : requests
    User --> WarningPreferences : configures
    ImageSearch --> WarningPreferences : applies
    ImageSearch --> ResultPage : returns
    ResultPage "1" o-- "0..*" StoredImage : contains
```

The search is read-only; stored images and warning preferences are reused rather than duplicated. Corresponding implementation: `src/Navigation.tsx`, `src/imageSearch.ts`, `src/server/services/imageSearch.ts`, `src/server/server.ts` and existing models.
