# Image Search and Filtering — Detailed Design Diagram

Implementation-level view of the UI, application and persistence responsibilities. Functional components and modules are represented as UML classifiers, not literal object-oriented classes.

```mermaid
classDiagram
    namespace UI {
        class Navigation {
            <<ReactComponent>>
            -search: string
            -privacy: PrivacyFilter
            -size: SizeFilter
            -sort: ImageSort
            -skip: number
            -count: number
            -loading: boolean
            +resetFilters()
        }
        class ImageSearchOptions {
            <<interface>>
            +search: string
            +privacy: PrivacyFilter
            +size: SizeFilter
            +sort: ImageSort
        }
        class ImageSearchParams {
            <<module>>
            +imageSearchParams(options) URLSearchParams
        }
    }
    namespace Application {
        class ImageRoutes {
            <<ExpressRoutes>>
            +GET_images()
            +GET_images_count()
            -buildWarningsFilter(warningsOnly)
        }
        class ImageSearchService {
            <<module>>
            +parseImageSearch(query) ImageSearchOptions
            +buildImageSearchFilter(options, warningFilter)
            +imageSearchSort(sort)
        }
    }
    namespace Persistence {
        class ImageModel {
            <<MongooseModel>>
            +find(filter, projection)
            +countDocuments(filter)
        }
        class WarningConfigModel {
            <<MongooseModel>>
            +findOne(query)
        }
    }
    Navigation ..> ImageSearchOptions
    Navigation --> ImageSearchParams : encodes criteria
    Navigation --> ImageRoutes : HTTP requests
    ImageRoutes --> ImageSearchService : validates and builds filter
    ImageSearchService ..> ImageSearchOptions
    ImageRoutes --> WarningConfigModel : existing watchlist lookup
    ImageRoutes --> ImageModel : matching rows and count
```

Source mapping: `src/Navigation.tsx` (UI state and HTTP lifecycle); `src/imageSearch.ts` (shared types and URL parameters); `src/server/services/imageSearch.ts` (validation, literal filename matching, size ranges, warning predicate composition, sort); `src/server/server.ts` (routes and existing warning lookup); `src/server/models/` (persistence). The `privacy` value is derived from shared `warningsOnly` and local `clearOnly` state. Both routes apply the same criteria; sorting and pagination apply only to the list.

Integration with existing batch actions: the Navigation search effect pauses during either all-files removal request and refreshes the current list and count after the request finishes (including on failure). The search criteria do not limit the scope of the existing batch-removal routes. Batch errors are displayed separately from search errors.
