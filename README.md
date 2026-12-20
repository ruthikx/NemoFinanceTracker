# Nemo - AI Personal Finance Tracker
<p align="center">
<img width="1672" height="941" alt="Nemo Finance Tracker Hero Banner" src="https://github.com/user-attachments/assets/ebb01481-fb65-4a14-8335-06c60e224144" />
</p>

## 🤝 Contributing

Contributions are welcome! NemoFinanceTracker is an open-source project, and developers are encouraged to help improve it.

You can contribute by:
- Suggesting new features.
- Improving the UI/UX.
- Adding themes and customization options.
- Fixing bugs and improving performance.

If you have an idea or want to work on an improvement, feel free to [open an issue](https://github.com/ruthikx/NemoFinanceTracker/issues) or submit a pull request.

Every contribution is appreciated!

Nemo is a full-stack personal finance application that combines:

- a dark, gold-themed Expo React Native mobile app;
- an Express 5 and TypeScript API;
- MongoDB persistence through Mongoose;
- Groq-powered AI finance guidance;
- PDF bank statement extraction;
- optional Plaid account and credit-card connections;
- scheduled Expo push notifications.

The repository contains an Android, iOS, and web client plus a separately runnable API server. The primary currency and localization are Indian Rupees (INR), although card data can store configurable currencies.

## Table of Contents

1. [Feature Overview](#feature-overview)
2. [Technology Stack](#technology-stack)
3. [Repository Structure](#repository-structure)
4. [Architecture](#architecture)
5. [Prerequisites](#prerequisites)
6. [Quick Start](#quick-start)
7. [Environment Configuration](#environment-configuration)
8. [Running the Project](#running-the-project)
9. [Authentication and Sessions](#authentication-and-sessions)
10. [Main Application Screens](#main-application-screens)
11. [API Reference](#api-reference)
12. [Data Models](#data-models)
13. [Statement Processing](#statement-processing)
14. [Plaid Integration](#plaid-integration)
15. [Nemo AI Integration](#nemo-ai-integration)
16. [Notifications](#notifications)
17. [Testing](#testing)
18. [Type Checking and Builds](#type-checking-and-builds)
19. [Production and Deployment](#production-and-deployment)
20. [Security Notes](#security-notes)
21. [Troubleshooting](#troubleshooting)
22. [Development Conventions](#development-conventions)

## Feature Overview

### Personal finance dashboard

- User greeting and profile name.
- Monthly income, expenses, balance, and safe-to-spend totals.
- Category-level spending and remaining budget.
- Latest transactions with category filtering.
- Pull-to-refresh support.
- API health status.

### Transaction management

- Add income and expense transactions manually.
- Edit and delete existing transactions.
- Categorize transactions under housing, food, transport, utilities, health, shopping, entertainment, education, or other.
- Filter transaction lists.
- Use voice input on supported platforms to populate amount, category, description, and income/expense type.
- Track transaction origin: manual, statement, voice, or Plaid.

### Budgets and goals

- Configure a monthly total spending limit.
- Configure category-specific monthly limits.
- Save and update savings goals.
- Add contributions to goals.
- Receive budget and goal threshold notifications.

### Bank statements

- Select and upload PDF statements.
- Extract text with `pdfjs-dist`.
- Reconstruct PDF text into lines.
- Parse dates and amounts.
- Categorize likely transactions.
- Review extracted rows before confirmation.
- Import confirmed transactions while preventing duplicate fingerprints.

### Credit cards

- Add and edit manual credit cards.
- Track balance, credit limit, available credit, due day, and APR.
- Connect supported credit accounts with Plaid Link.
- Synchronize card balances and transactions.
- Calculate utilization and aggregate card totals.

### Nemo AI chat

- Maintain persistent conversations.
- Send and receive finance-focused messages.
- Start a new chat.
- Include a snapshot of the user's financial data in AI context.
- Stream or return assistant responses depending on the API implementation.
- Display visual mood states while the assistant is thinking or analyzing.

### Authentication and onboarding

- Sign up with name, email, and password.
- Log in and refresh short-lived access tokens.
- Store tokens securely in Expo SecureStore.
- Complete onboarding or skip it.
- Restore existing sessions after app restart.

### Push notifications

- Register an Expo push token.
- Configure Android notification channels.
- Receive budget, goal, safe-to-spend, and monthly-summary notifications.
- Respect per-user notification preferences.
- Deduplicate notification logs.

## Technology Stack

| Area | Technology |
| --- | --- |
| Mobile/web client | Expo SDK 58, React 19, React Native 0.88 |
| Routing | Expo Router |
| State | Zustand, React Query |
| Forms and validation | React Hook Form, Zod |
| Charts and UI | React Native Gifted Charts, React Native SVG |
| Voice | Expo Speech Recognition |
| Secure local storage | Expo SecureStore |
| Push notifications | Expo Notifications |
| Server | Node.js, Express 5, TypeScript |
| Database | MongoDB, Mongoose 9 |
| Authentication | JSON Web Tokens, bcrypt |
| AI | Groq SDK |
| PDFs | pdfjs-dist, multer |
| Account connections | Plaid |
| Scheduler | node-cron |
| Security middleware | Helmet, CORS, express-rate-limit |

## Repository Structure

```text
Nemo/
|-- Read.md                         # Detailed project guide
|-- docs/
|   `-- SPEC.md                     # Short project specification
|-- app/
|   |-- app/                        # Expo Router screens and layouts
|   |   |-- (auth)/                 # Login and signup
|   |   |-- (onboarding)/           # First-run onboarding
|   |   `-- (tabs)/                 # Home, Money, Nemo, Plan, Settings
|   |-- src/
|   |   |-- api/                    # API client and typed feature clients
|   |   |-- components/             # Reusable UI components
|   |   |-- store/                  # Zustand authentication state
|   |   |-- theme/                  # Dark-gold theme and design tokens
|   |   `-- notifications.ts        # Expo notification setup
|   |-- assets/                     # Icons, splash, and images
|   |-- app.json                    # Expo configuration
|   |-- eas.json                    # EAS build profiles
|   |-- google-services.json        # Android Firebase configuration
|   |-- package.json
|   `-- tsconfig.json
|-- server/
|   |-- src/
|   |   |-- index.ts                # Server bootstrap
|   |   |-- routes.ts               # HTTP API routes
|   |   |-- middleware.ts           # Auth and Zod validation
|   |   |-- models.ts               # Mongoose models
|   |   `-- services/
|   |       |-- finance.ts          # Dashboard and monthly calculations
|   |       |-- statementParser.ts  # PDF parsing and categorization
|   |       |-- plaid.ts            # Plaid clients and card sync
|   |       `-- notifications.ts    # Expo push notification dispatch
|   |-- package.json
|   `-- tsconfig.json
|-- package.json                     # Workspace-level placeholder scripts
`-- .gitignore
```

## Architecture

```text
Expo App
  |-- Zustand SecureStore session
  |-- Expo Router protected routes
  |-- REST client
  `-- Expo notifications / speech / document picker
                 |
                 | HTTP or multipart HTTP
                 v
Express API (/api/v1)
  |-- JWT middleware
  |-- Zod validation
  |-- Finance routes
  |-- Statement upload routes
  |-- Plaid routes
  |-- Groq chat routes
  `-- Notification scheduler
                 |
                 v
MongoDB through Mongoose
```

The API uses bearer access tokens. Refresh tokens are rotated and stored as bcrypt hashes on the user record. The mobile client retries an authenticated request once after refreshing an expired access token.

The server listens on `0.0.0.0` and therefore can accept LAN/device connections when the host firewall permits it.

## Prerequisites

Required:

- Node.js 20 or newer.
- npm.
- MongoDB Atlas or a local MongoDB instance.
- A mobile simulator, physical device, or web browser.

Optional, depending on features:

- Expo Go or a custom development build.
- Groq API key.
- Plaid Sandbox credentials.
- Expo EAS project setup.
- Android Studio or Xcode.
- Firebase/Google Services configuration for Android pushes.

For Expo speech recognition and Plaid native Link, use a custom native development build rather than Expo Go when the platform requires it.

## Quick Start

From the repository root:

```powershell
cd server
npm install
Copy-Item .env.example .env
npm run dev
```

Create `server/.env` before starting the API.

Then open another terminal:

```powershell
cd app
npm install
Copy-Item .env.example .env
npm run android
```

The existing `app/.env.example` contains a local/LAN API URL example. Replace it with the server address reachable by the device or emulator.

On Android Emulator:

```text
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
```

On a physical Android or iOS device connected to the same Wi-Fi network:

```text
EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:4000
```

Find the LAN IP with `ipconfig`, then restart Expo after changing `.env`.

## Environment Configuration

### Server: `server/.env`

Required:

```dotenv
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
JWT_ACCESS_SECRET=replace-with-a-long-random-secret
JWT_REFRESH_SECRET=replace-with-a-different-long-random-secret
```

Optional server variables:

```dotenv
PORT=4000
CORS_ORIGIN=http://localhost:8081,http://localhost:19006

# Groq
GROQ_API_KEY=gsk_your_key
GROQ_CHAT_MODEL=openai/gpt-oss-120b

# Plaid
PLAID_CLIENT_ID=your-plaid-client-id
PLAID_SECRET=your-plaid-sandbox-secret
PLAID_ENV=sandbox
PLAID_COUNTRY_CODES=US
PLAID_TOKEN_ENCRYPTION_KEY=replace-with-an-independent-random-secret
PLAID_ANDROID_PACKAGE_NAME=com.ruthikx.nemo
PLAID_REDIRECT_URI=
```

Notes:

- `PORT` defaults to `4000`.
- `CORS_ORIGIN` accepts a comma-separated list. If omitted, CORS allows the request origin.
- `GROQ_CHAT_MODEL` defaults to `openai/gpt-oss-120b`.
- `PLAID_ENV` accepts `sandbox` or `production`; anything other than `production` uses Sandbox.
- `PLAID_COUNTRY_CODES` defaults to `US`. Use comma-separated Plaid country codes if needed.
- Plaid access tokens are encrypted at rest using AES-256-GCM.
- If `PLAID_TOKEN_ENCRYPTION_KEY` is omitted, Plaid falls back to a derived key from `JWT_ACCESS_SECRET`. This fallback can break access to old Plaid tokens if the JWT secret changes.
- Keep all server secrets out of source control.

### Client: `app/.env`

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
```

Do not place private server secrets in `EXPO_PUBLIC_*`; Expo variables are included in the client bundle. Restart Expo with the appropriate cache-reset command after environment changes:

```powershell
npx expo start -c
```

## Running the Project

### Start MongoDB

Use MongoDB Atlas or a local MongoDB daemon. Atlas is recommended for the current mobile-development workflow because it is reachable from an emulator and physical device.

### Start the API

```powershell
cd server
npm run dev
```

The development server watches `src/**/*.ts` using `tsx`.

Check it from a browser or terminal:

```text
http://localhost:4000/health
```

Expected shape:

```json
{
  "status": "ok",
  "service": "nemo-api",
  "database": "connected"
}
```

### Start Expo

```powershell
cd app
npm run start
```

Platform shortcuts:

```powershell
npm run android
npm run ios
npm run web
```

For native Plaid or speech features, create/run a development build:

```powershell
cd app
npx expo run:android
```

or:

```powershell
npx expo run:ios
```

## Authentication and Sessions

### Access and refresh tokens

- Access tokens expire after 15 minutes.
- Refresh tokens expire after 30 days.
- Access tokens are sent as `Authorization: Bearer <token>`.
- The refresh endpoint is `POST /api/v1/auth/refresh`.
- Refresh tokens are rotated and hashed before storage.
- Logging out removes the stored refresh-token hash.

The Expo client stores:

```text
nemo.access
nemo.refresh
nemo.user
```

in Expo SecureStore. A 401 response triggers one refresh attempt. If refresh fails, the local session is cleared.

### Password policy

- Minimum 8 characters.
- Maximum 72 characters.
- Passwords are hashed with bcrypt at cost 12.

Email values are lowercased and stored as unique keys.

## Main Application Screens

| Route | Purpose |
| --- | --- |
| `/(auth)/login` | Email/password login |
| `/(auth)/signup` | Account registration |
| `/(onboarding)` | First-run financial profile and preferences |
| `/(tabs)` | Monthly finance dashboard |
| `/(tabs)/money` | Transactions, statements, cards, and voice entry |
| `/(tabs)/nemo` | Persistent AI chat |
| `/(tabs)/plan` | Budgets and savings goals |
| `/(tabs)/settings` | Profile, notification, and session settings |

The root layout uses protected Expo routes. Users are sent to authentication, onboarding, or tabs according to session and onboarding state.

## API Reference

All application endpoints are mounted under:

```text
/api/v1
```

Except health checks, `GET /health` is served at the root.

### Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Database/service health |
| `GET` | `/api/v1/health` | No | API status |

### Authentication

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/auth/signup` | Create account |
| `POST` | `/auth/login` | Login |
| `POST` | `/auth/refresh` | Rotate refresh and access tokens |
| `POST` | `/auth/logout` | Revoke refresh token |

Auth requests are limited to 20 requests per 15-minute window per client.

### User and onboarding

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/me` | Current user and profile |
| `PATCH` | `/me` | Update name and notification preferences |
| `DELETE` | `/me` | Delete account data |
| `GET` | `/onboarding` | Get onboarding state |
| `PUT` | `/onboarding/:step` | Save one onboarding step |
| `POST` | `/onboarding/complete` | Mark onboarding complete |
| `POST` | `/onboarding/parse-voice` | Extract basic fields from onboarding speech |

### Transactions and income

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/transactions` | List transactions; optional `category` and `month=YYYY-MM` filters |
| `POST` | `/transactions` | Create transaction |
| `PATCH` | `/transactions/:id` | Update transaction |
| `DELETE` | `/transactions/:id` | Delete transaction |
| `GET` | `/income-sources` | List income sources |
| `POST` | `/income-sources` | Create income source |
| `PATCH` | `/income-sources/:id` | Update income source |
| `DELETE` | `/income-sources/:id` | Delete income source |

### Budgets and goals

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/budgets/:month` | Get monthly budget |
| `PUT` | `/budgets/:month` | Create or replace monthly budget |
| `GET` | `/goals` | List savings goals |
| `POST` | `/goals` | Create savings goal |
| `PATCH` | `/goals/:id` | Update goal |
| `DELETE` | `/goals/:id` | Delete goal |
| `POST` | `/goals/:id/contribute` | Add a savings contribution |

### Dashboard and insights

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/dashboard?month=YYYY-MM` | Income, expenses, safe-to-spend, categories, and recent transactions |
| `GET` | `/insights?month=YYYY-MM` | Finance insights and summary |

### Statements

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/statements` | Multipart PDF upload using field name `file` |
| `GET` | `/statements` | List uploaded statements |
| `GET` | `/statements/:id` | Get statement status and extracted rows |
| `PATCH` | `/statements/:id/rows` | Edit extracted rows |
| `POST` | `/statements/:id/confirm` | Confirm and import transactions |
| `DELETE` | `/statements/:id` | Delete a statement |

### Credit cards and Plaid

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/cards` | List cards and summary |
| `POST` | `/cards` | Create a manual card |
| `PATCH` | `/cards/:id` | Update a manual card |
| `DELETE` | `/cards/:id` | Delete a card |
| `POST` | `/cards/:id/sync` | Synchronize a Plaid card/item |
| `POST` | `/plaid/link-token` | Create a Plaid Link token |
| `POST` | `/plaid/exchange-token` | Exchange public token and load accounts |

### Conversations and AI

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/conversations` | List conversations |
| `POST` | `/conversations` | Create conversation |
| `GET` | `/conversations/:id` | Get conversation messages |
| `DELETE` | `/conversations/:id` | Delete a conversation |
| `DELETE` | `/conversations` | Delete all conversations |
| `POST` | `/conversations/:id/messages` | Send a message and receive Nemo's response |

### Notifications

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/push-tokens` | Register or replace a push token |
| `GET` | `/notification-prefs` | Get notification preferences |
| `PATCH` | `/notification-prefs` | Update notification preferences |

### Example API request

```http
POST /api/v1/transactions
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "type": "expense",
  "amount": 450,
  "category": "food",
  "description": "Dinner",
  "date": "2026-12-18",
  "origin": "manual"
}
```

### Error format

Errors use a consistent JSON shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid input"
  }
}
```

## Data Models

### User

- Name and lowercase email.
- bcrypt password hash.
- Onboarding status, step, and skipped sections.
- Notification preferences.
- Expo push tokens.
- bcrypt refresh-token hash.

### Profile

- Age range.
- Employment status and occupation.
- Estimated category costs.
- Current savings and debt.
- Goals and challenges.

### IncomeSource

- Name and source type.
- Monthly, annual, weekly, or biweekly amount/frequency.
- Optional primary source flag.

### Transaction

- Income or expense.
- Amount and category.
- Description and date.
- Origin and optional statement/card/Plaid references.
- Fingerprint for statement de-duplication.

### Budget

- Month in `YYYY-MM` format.
- Total limit.
- Category-level limits.

### SavingsGoal

- Title and target amount.
- Saved amount and monthly contribution.
- Target date and active/completed status.
- Contribution history.

### Statement

- Original file name.
- Uploaded, processing, review, confirmed, or failed status.
- Period and extracted transactions.
- Summary totals and categories.

### Conversation and Message

- User-owned conversation metadata.
- Conversation title and memory summary.
- Ordered messages with role and content.
- Tools used metadata.

### NotificationLog

- Type and route.
- Dedupe key.
- Delivered title/body.
- Sent timestamp.

### PlaidItem and CreditCard

- Plaid item identity and encrypted access token.
- Institution metadata and sync cursor.
- Manual or Plaid card source.
- Balance, limit, due date, APR, and utilization fields.

## Statement Processing

Upload processing follows this flow:

1. Multer receives a PDF upload.
2. The server stores/assembles the statement record.
3. `pdfjs-dist` extracts text items.
4. Text items are grouped into visual lines using Y-coordinates and X positions.
5. A local parser detects dates, amounts, descriptions, type, and categories.
6. If local parsing finds no transactions and Groq is configured, an LLM fallback parses the statement text.
7. The statement enters `review`.
8. The user edits rows when necessary.
9. Confirmation creates transactions and marks the statement confirmed.

Supported PDF behavior:

- Text-based PDFs are supported.
- Password-protected PDFs return `PASSWORD_PROTECTED`.
- Scanned image-only PDFs are not fully supported and may return `UNREADABLE`.
- Extracted rows are not imported until confirmation.
- Duplicate statement transactions are guarded by fingerprints where applicable.

## Plaid Integration

Plaid is optional. The server returns `503` with `PLAID_NOT_CONFIGURED` when credentials are missing.

Card setup:

1. The app requests a Plaid Link token.
2. Plaid Link opens in a native custom build.
3. The app sends the public token and institution metadata to the server.
4. The server exchanges it for an access token.
5. The access token is encrypted and stored.
6. Accounts and transactions are synchronized.

Relevant environment variables:

- `PLAID_CLIENT_ID`
- `PLAID_SECRET`
- `PLAID_ENV`
- `PLAID_COUNTRY_CODES`
- `PLAID_ANDROID_PACKAGE_NAME`
- `PLAID_REDIRECT_URI`
- `PLAID_TOKEN_ENCRYPTION_KEY`

Users can always enter cards manually if Plaid is unavailable or unsupported on web.

## Nemo AI Integration

Groq is optional. When `GROQ_API_KEY` is absent, affected AI features should return a non-AI fallback or configuration error depending on the endpoint.

The chat endpoint uses the selected Groq chat model and a finance-focused context containing account information and relevant data. AI answers should be treated as informational guidance, not as certified financial advice.

The default model is:

```text
openai/gpt-oss-120b
```

Override it with `GROQ_CHAT_MODEL`.

## Notifications

The notification scheduler runs cron tasks after API startup. It checks:

- 80% and 100% category budget thresholds.
- 80% and 100% total monthly budget thresholds.
- Goal 50% and 100% thresholds.
- Safe-to-spend alerts.
- Monthly summaries.

Notification preferences are:

- `budget`
- `goals`
- `spendLimit`
- `monthlySummary`

Expo push notifications:

- Require a valid Expo push token.
- Require notification permission on the device.
- Use the Expo EAS project ID from `app.json`.
- Android additionally uses a notification channel configured by the app.

Notification logs use dedupe keys to avoid repeatedly sending the same threshold.

## Testing

The server includes direct TypeScript test scripts rather than a separate test framework.

Run all server tests:

```powershell
cd server
npm test
```

The test script executes:

- `src/services/finance.test.ts`
- `src/services/statementParser.test.ts`
- `src/services/notifications.test.ts`
- `src/services/plaid.test.ts`

The tests cover finance calculations, statement parsing utilities, notification thresholds and dedupe behavior, and Plaid helpers.

When changing a service, run the smallest relevant test first, then the complete server test command.

The app currently does not define a test script.

## Type Checking and Builds

### API type check

```powershell
cd server
npm run typecheck
```

### API build

```powershell
cd server
npm run build
npm start
```

The build writes JavaScript to `server/dist`.

### Client type check

```powershell
cd app
npx tsc --noEmit
```

### Expo web export

```powershell
cd app
npx expo export --platform web
```

### EAS builds

Development APK profile:

```powershell
cd app
npx eas build --profile development --platform android
```

Preview APK profile:

```powershell
npx eas build --profile preview --platform android
```

The EAS project ID is configured in `app/app.json`.

## Production and Deployment

### API

A production-style API process requires:

1. A secure MongoDB Atlas connection.
2. Strong, separately generated JWT secrets.
3. A dedicated Plaid encryption key.
4. An explicitly configured `CORS_ORIGIN`.
5. Groq and Plaid credentials, if features are enabled.
6. HTTPS termination through a reverse proxy or hosting platform.

Build and run:

```powershell
cd server
npm run build
npm start
```

For a hosted API, set:

```text
PORT=<host-provided-port>
MONGODB_URI=<secret>
JWT_ACCESS_SECRET=<secret>
JWT_REFRESH_SECRET=<secret>
CORS_ORIGIN=<app-origins>
```

### Expo app

Set `EXPO_PUBLIC_API_URL` to the public HTTPS API origin before generating app builds.

Use EAS secrets/environment profiles for any public build-time configuration. Private keys must remain server-side.

Before release:

- Verify package and bundle identifiers.
- Confirm Android notification configuration.
- Confirm microphone and speech permissions.
- Verify the Apple/Android privacy declarations.
- Test on physical devices.
- Test Plaid with the appropriate environment.
- Test PDF statements against real text-based documents.
- Add a production privacy policy and support URL where required.

## Security Notes

- Never commit `.env`, access tokens, refresh tokens, MongoDB credentials, Groq keys, Plaid secrets, or encryption keys.
- Use unique, high-entropy JWT secrets.
- Use a stable, independent `PLAID_TOKEN_ENCRYPTION_KEY`.
- Store refresh tokens only as hashes.
- Restrict CORS origins in production.
- Put the API behind HTTPS.
- Use MongoDB network allowlists and least-privileged database users.
- Keep account operations scoped to `request.userId`.
- Validate request bodies with Zod.
- Review PDF uploads and multipart limits.
- Keep Expo push token handling and notification preferences user-scoped.
- Do not store plaintext third-party access tokens in the client.

## Troubleshooting

### API reports `MONGODB_URI is required`

Create `server/.env` and set `MONGODB_URI`. Restart `npm run dev`.

### API reports `JWT secrets are required`

Set both `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` in `server/.env`.

### Mobile app cannot reach the API

Check:

1. The API is running.
2. `EXPO_PUBLIC_API_URL` is reachable from the device.
3. Android Emulator uses `10.0.2.2`, not `localhost`.
4. Physical devices use the host's LAN IP.
5. Windows Firewall permits Node on port `4000`.
6. Expo was restarted after changing `.env`.

Test health:

```text
http://YOUR_SERVER_ADDRESS:4000/health
```

### API health shows MongoDB disconnected

- Verify the MongoDB URI.
- Check username/password escaping.
- Check Atlas network access.
- Confirm the database cluster is active.

### Login succeeds but the app loses the session

- SecureStore may be unavailable in some web contexts.
- Clear app storage and log in again.
- Confirm `nemo.access`, `nemo.refresh`, and `nemo.user` handling.

### Statement extraction returns no transactions

- Confirm the PDF contains selectable text.
- Scanned image-only statements require OCR support, which is not the primary parser path.
- Try uploading an unlocked statement.
- Set `GROQ_API_KEY` if local parsing fails and LLM fallback is desired.

### Plaid reports not configured

Set `PLAID_CLIENT_ID` and `PLAID_SECRET`. Use Sandbox unless the environment is intentionally production.

### Plaid Link says native module unavailable

Run a custom native development build:

```powershell
cd app
npx expo run:android
```

Web and Expo Go generally require manual card entry.

### Push notifications do not arrive

- Confirm notification permissions.
- Confirm an EAS project ID exists.
- Confirm the app registered a push token.
- Confirm the push token was sent to `/api/v1/push-tokens`.
- Confirm the relevant notification preference is enabled.
- Check that the server can reach the Expo Push API.

### TypeScript build errors

Run both checks:

```powershell
cd server
npm run typecheck

cd ../app
npx tsc --noEmit
```

## Development Conventions

- Keep API routes in `server/src/routes.ts` for the current project shape.
- Keep data models in `server/src/models.ts`.
- Put reusable server calculations in `server/src/services`.
- Put reusable app API calls in `app/src/api`.
- Keep Expo route screens under `app/app`.
- Use the existing dark-gold theme tokens instead of introducing unrelated visual styles.
- Use Zod for API input validation.
- Scope database queries by `request.userId`.
- Preserve transaction origins and statement/card references.
- Use the Indian currency format helper for INR UI values.
- Never expose private server environment values through `EXPO_PUBLIC_*`.
- Run server tests and type checks after service changes.
