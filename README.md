# IDX Exchange — Property Search

A real estate search application built during the IDX Exchange Software Development Engineering internship. Users can filter and sort listings, browse pages of results, and open property details with photos, a map, and open house information.

![Property search running locally with real listing data](docs/images/property-listings.png)

React runs on port 3000 and sends `/api/*` requests through its development proxy to Express on port 5000. Express queries MySQL on port 3306 through a shared connection pool. The frontend never connects directly to the database.

## Technology stack

These versions match the lockfiles and the local environment used to verify this project.

| Area | Technologies |
| --- | --- |
| Runtime | Node.js 24.21.0, npm 11.19.0 |
| Frontend | React / React DOM 18.3.1, React Router 6.30.6, React Scripts 5.0.1, PropTypes 15.8.1, JavaScript, CSS |
| Backend | Express 5.2.1, MySQL2 3.24.5, dotenv 18.0.5, cors 2.8.6, nodemon 3.1.14 |
| Database | MySQL 8.0.46 in Docker; Docker Engine 29.10.2 |
| Testing | Backend Jest 30.5.2, Supertest 7.3.1; frontend Jest 27.5.1 through React Scripts, React Testing Library 16.3.3 |

Backend code uses ES modules. Routes live in `backend/routes/`, and database index scripts are in `backend/sql/`. Frontend code is organized into `api/`, `components/`, `pages/`, `hooks/`, and `utils/`; `hooks/` is currently a placeholder.

## Local setup

Install Git, Node.js 24 with npm, and Docker Desktop. Start Docker Desktop and make sure it is not paused. MySQL runs inside Docker; a separate MySQL installation is not needed. The commands below use a Bash-compatible shell, such as macOS Terminal, Linux, or WSL.

Obtain `rets_property.sql` and `rets_openhouse.sql` from the internship team. They contain the schema and listing data and are not included in this repository. You also need access to the repository.

### 1. Clone and install dependencies

```bash
git clone https://github.com/taoscohy/IDX-Exchange-SDE.git
cd IDX-Exchange-SDE
(cd backend && npm ci)
(cd frontend && npm ci)
```

Use `npm ci` to install the versions recorded in each package lockfile.

### 2. Create and populate the database

For a fresh installation, choose a local database password and replace `replace_with_a_local_password` below. Use that same password in `backend/.env` in the next step.

```bash
docker run --name idx-mysql-local \
  -e MYSQL_ROOT_PASSWORD=replace_with_a_local_password \
  -e MYSQL_DATABASE=rets \
  -p 127.0.0.1:3306:3306 \
  -v idx-mysql-data:/var/lib/mysql \
  -d mysql:8.0
docker logs idx-mysql-local
```

Wait for MySQL to report that it is ready for connections. The named volume preserves the database when the container stops. For an existing installation, use `docker start idx-mysql-local` instead of creating another container; skip imports if both tables are already populated.

Replace the two input paths with the locations of your SQL files. Run these commands from the repository root:

```bash
docker exec -i idx-mysql-local sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot rets' < /absolute/path/to/rets_property.sql
docker exec -i idx-mysql-local sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot rets' < /absolute/path/to/rets_openhouse.sql
```

The imports can take several minutes. Run the index scripts once after importing:

```bash
docker exec -i idx-mysql-local sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --init-command="SET SESSION sql_mode = 0" -uroot rets' < backend/sql/indexes.sql
docker exec -i idx-mysql-local sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --init-command="SET SESSION sql_mode = 0" -uroot rets' < backend/sql/property-filter-indexes.sql
```

The session-only SQL mode setting allows index creation on the supplied table's legacy zero-date default. It does not change the server's global configuration. Repeating the imports or index scripts against an existing setup can produce duplicate-table or duplicate-index errors.

Verify the tables and row counts:

```bash
docker exec idx-mysql-local sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "SHOW TABLES; SELECT COUNT(*) FROM rets_property; SELECT COUNT(*) FROM rets_openhouse; SHOW INDEXES FROM rets_property;" rets'
```

Both counts should be greater than zero. The dataset used for the screenshot contains 55,212 properties and 13,433 open houses; newer files may have different counts.

### 3. Configure and start the backend

Create `backend/.env` with your local database settings:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=replace_with_a_local_password
DB_NAME=rets
```

From the repository root:

```bash
cd backend
npm run dev
```

The server listens on port 5000 and nodemon restarts it after code changes. In another terminal, verify the database connection:

```bash
curl http://localhost:5000/api/health
```

Expected response: `{"status":"ok","database":"connected"}`. If it fails, check that Docker and the container are running and that the `.env` settings match the database.

### 4. Start the frontend

In a separate terminal, from the repository root:

```bash
cd frontend
npm start
```

Open `http://localhost:3000`. Keep both servers running. Ports 3000, 5000, and 3306 must be available.

To display embedded maps, enable the Google Maps Embed API for your Google Cloud project and create `frontend/.env`:

```env
REACT_APP_GOOGLE_MAPS_API_KEY=your_maps_embed_key
```

Restrict this browser-visible key to the Maps Embed API and the `http://localhost:3000/*` website referrer. Restart the frontend after changing it. Without a key, listings and details still work, and valid coordinates still provide a directions link. Environment files are ignored by Git; do not commit credentials or keys.

## API reference

The base URL is `http://localhost:5000`. Examples below were checked against the local dataset; IDs, counts, and dates may differ with another import. Listing IDs are strings of 1–255 letters, digits, underscores, or hyphens.

### `GET /`

```bash
curl http://localhost:5000/
```

Returns `200` with plain text:

```text
IDX backend is running
```

### `GET /api/health`

```bash
curl http://localhost:5000/api/health
```

Returns `200` when a database query succeeds:

```json
{"status":"ok","database":"connected"}
```

A database connection failure returns `500` with `{"status":"error","database":"disconnected"}`.

### `GET /api/properties`

| Query parameter | Behavior |
| --- | --- |
| `limit` | Whole number from 1 to 100; defaults to 20. |
| `offset` | Nonnegative whole number of rows to skip; defaults to 0. |
| `city` | Nonblank text, at most 100 characters. Matches the whole city name, ignoring case and surrounding spaces. |
| `zipcode` | Five digits or ZIP+4, such as `92602` or `92602-1234`. Send without surrounding spaces. |
| `minPrice`, `maxPrice` | Inclusive price bounds; finite numbers of zero or greater. Minimum cannot exceed maximum. |
| `beds` | Minimum bedrooms; a nonnegative whole number. |
| `baths` | Minimum bathrooms; nonnegative numbers including decimals such as `2.5`. |
| `sortBy` | One of `L_SystemPrice`, `ListingContractDate`, `LM_Int2_3`, or `L_Keyword2`. |
| `sortOrder` | `asc` or `desc`, case-insensitive; defaults to `asc`. |

Filters combine with AND. Without `sortBy`, results are ordered by `L_ListingID`. Explicit sorting uses listing ID and row ID to break ties. Omit unused filters rather than sending empty values.

```bash
curl 'http://localhost:5000/api/properties?limit=1&offset=0'
```

Returns `200`. This response excerpt omits the long `L_Photos` field from the result:

```json
{
  "total": 55212,
  "limit": 1,
  "offset": 0,
  "results": [{
    "L_ListingID": "1000291026",
    "L_Address": "0 Panoche Road Pcl 1 Road",
    "L_City": "Other",
    "L_State": "CA",
    "L_SystemPrice": 1499900,
    "L_Keyword2": 3,
    "LM_Dec_3": null,
    "LM_Int2_3": 1680
  }]
}
```

`total` counts all matching properties, independently of the requested page. No matches or an offset beyond the results returns an empty `results` array. Each result also includes `L_Photos`, a JSON array stored as text.

A combined search with sorting:

```bash
curl 'http://localhost:5000/api/properties?city=Irvine&minPrice=300000&beds=3&sortBy=L_SystemPrice&sortOrder=asc&limit=20&offset=0'
```

### `GET /api/properties/:id`

```bash
curl http://localhost:5000/api/properties/1189768964
```

Returns `200` with the full database row. Selected fields from the response:

```json
{
  "L_ListingID": "1189768964",
  "L_Address": "2065 W Orange Grove",
  "L_City": "Pomona",
  "L_State": "CA",
  "L_Zip": "91768",
  "L_SystemPrice": 825000,
  "L_Keyword2": 6,
  "LM_Dec_3": "2.0",
  "LM_Int2_3": 1710,
  "YearBuilt": 1955,
  "LotSizeAcres": "0.2358"
}
```

MySQL decimal columns are returned as strings by the current driver configuration; missing values can be `null`.

### `GET /api/properties/:id/openhouses`

```bash
curl http://localhost:5000/api/properties/1189768964/openhouses
```

Returns `200` with an array of complete open house rows, ordered by date, start time, then row ID. Selected fields from the response:

```json
[{
  "id": 2,
  "L_ListingID": "1189768964",
  "OpenHouseDate": "2026-09-19T07:00:00.000Z",
  "OH_StartTime": "11:00:00",
  "OH_EndTime": "14:00:00"
}]
```

The full rows include `all_data`, whose JSON text may contain `OpenHouseRemarks`. An existing property without events returns `[]`. Events are not filtered to future dates.

### Error responses

| Request or condition | Status | JSON response |
| --- | --- | --- |
| `GET /api/properties?minPrice=abc` | 400 | `{"error":"minPrice must be a valid, positive number"}` |
| `GET /api/properties/bad%20id` | 400 | `{"error":"listingId must contain 1 to 255 letters, digits, underscores, or hyphens"}` |
| Unknown property on either detail endpoint | 404 | `{"error":"Property not found"}` |
| Database failure during a listings search | 500 | `{"error":"Failed to retrieve properties"}` |
| Database failure during detail or open-house lookup | 500 | `{"error":"Internal server error"}` |

Other invalid query parameters return `400` with a message naming the failed validation. Despite the numeric error message saying “positive,” zero is accepted for price, beds, and baths.

## Database schema

The supplied dumps use RETS column names. Both tables have an auto-incrementing integer `id` primary key. `L_ListingID` is indexed but is not declared unique.

| `rets_property` column | Type | Meaning |
| --- | --- | --- |
| `L_ListingID` | VARCHAR(255) | Listing identifier used by the API and open-house lookup |
| `L_Address`, `L_City`, `L_State`, `L_Zip` | VARCHAR | Address and search location |
| `L_SystemPrice` | INT | Price |
| `L_Keyword2`, `LM_Int2_3`, `L_Keyword5` | INT | Bedrooms, square feet, garage spaces |
| `LM_Dec_3` | DECIMAL(4,1) | Bathrooms |
| `ListingContractDate` | DATE | Date used for listing-date sorting |
| `L_Photos` | LONGTEXT | JSON text containing photo URLs; may be missing or malformed |
| `L_Remarks` | MEDIUMTEXT | Property description |
| `LMD_MP_Latitude`, `LMD_MP_Longitude` | DECIMAL(18,15), DECIMAL(19,15) | Map coordinates |
| `YearBuilt`, `LotSizeAcres` | INT, DECIMAL(10,4) | Year built and lot area in acres |
| `L_Type_`, `L_Status` | VARCHAR(50) | Property type and status |

| `rets_openhouse` column | Type | Meaning |
| --- | --- | --- |
| `L_ListingID` | VARCHAR(255) | Listing identifier linking an event to a property |
| `OpenHouseDate` | DATE | Event date |
| `OH_StartTime`, `OH_EndTime` | TIME | Event times |
| `OH_StartDate`, `OH_EndDate` | DATE | Event start and end dates from the import |
| `all_data` | LONGTEXT | JSON text containing remarks and other source fields |

The application associates properties and open houses through `L_ListingID`: a property can have zero or multiple events. This is an application-level relationship, not an enforced foreign key. In the supplied schema, `rets_property` uses InnoDB and `rets_openhouse` uses MyISAM; orphaned open-house rows can exist. The API checks for a property before returning its events.

The dump includes listing-ID indexes. `backend/sql/` adds price, bedroom, bathroom, city/price, ZIP/price, and bedroom/price indexes. The city index uses the same `LOWER(TRIM(L_City))` expression as the query.

## Tests and checks

From the repository root:

```bash
(cd backend && npm test -- --runInBand --watchman=false --coverage --collectCoverageFrom='routes/**/*.js' --collectCoverageFrom=app.js --coverageReporters=text)
(cd frontend && CI=true npm test -- --watchAll=false --runInBand --watchman=false --coverage --coverageReporters=text)
(cd frontend && npm run lint)
(cd frontend && npm run build)
```

Backend tests mock the database pool, and frontend tests mock API requests. Neither suite requires a running database or server. `CI=true` and `--watchAll=false` make the frontend command finish after one run. The target is at least 70% line and statement coverage on backend routes and frontend components.

## Known issues and future improvements

- Listing data is a static import. Prices, statuses, and open-house dates can be out of date; the API currently returns historical events too.
- External photo URLs can expire. Listing cards show a fallback for failed images, but the detail gallery does not yet provide the same failed-image fallback.
- Maps are hidden when either coordinate is missing, invalid, or zero. Embedded maps also need a configured Maps Embed API key.
- The SQL dumps contain legacy defaults and do not enforce the relationship between properties and open houses. Setup must use the supplied schema and handle its SQL-mode requirements.
- The frontend dependency tree reported 74 npm audit findings during setup verification. Dependency upgrades need a separate review; installation, tests, lint, and the build currently pass.

Future improvements include refreshing listing data, filtering out past open houses, extending the gallery's image-error handling, updating the frontend toolchain, and replacing the legacy schema with migrations and validated relationships. These are not part of the current Week 11 implementation.
