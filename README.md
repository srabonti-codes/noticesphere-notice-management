# NoticeSphere

NoticeSphere is a full-stack campus notice and announcement platform. It combines a React web application with an Express API, MongoDB persistence through Prisma, and real-time and browser push notifications. The repository showcases the application's source code and architecture; it is not a deployment bundle.

## Contents

- [Project overview](#project-overview)
- [Features](#features)
- [Technology and architecture](#technology-and-architecture)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Local setup](#local-setup)
- [Environment configuration](#environment-configuration)
- [Development commands](#development-commands)
- [Roles and permissions](#roles-and-permissions)
- [Security considerations](#security-considerations)
- [Implementation notes](#implementation-notes)
- [License](#license)

## Project overview

The application has a React single-page frontend and an Express API:

| Module | Purpose | Local development URL |
| --- | --- | --- |
| `Frontend/` | Campus notice feed, account, and administration interface | `http://localhost:5173` |
| `Backend/` | REST API, authentication, persistence, uploads, and notifications | `http://localhost:5000` |

The API persists user accounts, notices, comments, likes, shares, and notification subscriptions in MongoDB through Prisma. The browser application communicates with the API over HTTP and uses an authenticated WebSocket connection for live events.

## Features

### Campus notice experience

- View notices relevant to the signed-in user's role, department, session, and section.
- Organize and filter notices by category.
- Create, edit, and delete notices according to the user's role and approval status.
- Attach an image to a notice when Cloudinary is configured.
- Like, comment on, reply to, and share notices.

### Accounts and role workflows

- Register and sign in as a student, teacher, or administrator.
- Verify accounts and reset passwords using email one-time passwords (OTPs).
- Manage profile details and account passwords.
- Require administrator approval before teacher accounts can publish notices.
- Let administrators review teacher applications and manage student and teacher account status.

### Notifications and administration

- Display in-app notifications for notice and social activity.
- Deliver live notification events over an authenticated WebSocket connection.
- Support browser push subscriptions when VAPID credentials and a secure browser origin are configured.
- Provide administrator insights and campus user management.
- Install the frontend as a Progressive Web App (PWA) with its configured service worker and application manifest.

## Technology and architecture

- **Frontend:** React 19, Vite 8, React Router 7, Tailwind CSS 4, Axios, and Recharts.
- **API:** Node.js, Express 5, cookie-parser, and WebSocket (`ws`).
- **Persistence:** MongoDB with Prisma 6.
- **Account security:** bcryptjs password hashing, JWT-based sessions, HTTP-only cookies, and server-side role checks.
- **Optional integrations:** Nodemailer with Gmail SMTP, Cloudinary media storage, and Web Push with VAPID keys.
- **PWA tooling:** `vite-plugin-pwa` with the project's custom service worker.

```mermaid
flowchart LR
    U[Student, teacher, or administrator] --> W[React and Vite PWA]
    W -->|HTTP with session cookie| A[Express REST API]
    W <-->|Authenticated WebSocket| A
    A --> R[Routes and controllers]
    R --> P[Prisma Client]
    P --> D[(MongoDB)]
    R --> E[Email OTP provider]
    R --> C[Cloudinary image storage]
    R --> N[Web Push provider]
```

The API mounts feature routes under `/api` and enforces session and role checks in its middleware and controllers. The frontend and API are separate Node.js projects with their own package manifests and lockfiles.

## Repository structure

```text
NoticeSphere/
├── Backend/
│   ├── Config/                 # Prisma and Cloudinary clients
│   ├── Controllers/            # Authentication, notices, users, and notifications
│   ├── Middlewares/            # JWT authentication and authorization
│   ├── prisma/schema.prisma    # MongoDB models and relations
│   ├── Routes/                 # REST API route definitions
│   ├── uploads/                # Temporary upload destination; contents are ignored
│   ├── utils/                  # Email, OTP, realtime, push, and validation helpers
│   ├── app.js
│   ├── package.json
│   ├── package-lock.json
│   └── .env.example
├── Frontend/
│   ├── public/                 # PWA icons and application images
│   ├── src/
│   │   ├── Component/
│   │   ├── Context/
│   │   ├── Layout/
│   │   ├── Page/
│   │   └── Route/
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
├── .env.example                # Frontend API URL template
├── .gitignore
├── LICENSE
└── README.md
```

The package lockfiles are retained for reproducible dependency installation. Runtime data, uploaded files, environment values, dependencies, and build outputs are not source files and are excluded by `.gitignore`.

## Prerequisites

- Node.js 20.19.0 or newer, and npm.
- A MongoDB database reachable by the backend (local MongoDB or a hosted instance).
- A Gmail account with an application password for registration and password-reset OTP email.
- Optional Cloudinary account credentials for notice images.
- Optional VAPID key pair for browser push notifications.

The API defaults to port `5000`; Vite uses its default development port `5173`.

## Local setup

Clone the repository:

```powershell
git clone https://github.com/srabonti-codes/noticesphere-notice-management.git
cd noticesphere-notice-management
```

### 1. Configure and run the API

In PowerShell:

```powershell
cd .\Backend
Copy-Item .env.example .env
npm ci
npx prisma generate
npx prisma db push
npm run dev
```

Edit `Backend/.env` before starting. Set `DATABASE_URL`, generate a unique `JWT_SECRET`, and configure `GMAIL_USER` and `GMAIL_PASS` to enable account OTP email. `npx prisma db push` connects to the configured MongoDB database and synchronizes its schema.

The server listens on `http://localhost:5000` by default. REST endpoints are mounted under `/api`; this project does not currently configure an OpenAPI/Swagger documentation endpoint.

### 2. Configure and run the frontend

In a second terminal from the repository root:

```powershell
cd .\Frontend
Copy-Item ..\.env.example .env
npm ci
npm run dev
```

Open the Vite URL printed in the terminal. The default API address is `http://localhost:5000`. Keep the backend's `FRONTEND_URL` value aligned with the actual frontend origin so browser API requests and the WebSocket connection pass the configured origin checks.

## Environment configuration

The committed example files contain variable names and safe placeholders only. Never commit populated `.env` files.

### Frontend variables

Copy the root `.env.example` to `Frontend/.env`:

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_API_URL` | Backend origin used for HTTP requests and WebSocket events | `http://localhost:5000` |

Vite embeds `VITE_*` variables in browser code. Do not put credentials, private keys, or server secrets in frontend variables.

### Backend variables

Copy `Backend/.env.example` to `Backend/.env`:

| Variable | Purpose | Required for |
| --- | --- | --- |
| `DATABASE_URL` | MongoDB connection string | API persistence |
| `PORT` | HTTP and WebSocket server port | Optional; defaults to `5000` |
| `NODE_ENV` | Runtime environment | Cookie/security behavior |
| `FRONTEND_URL` | Comma-separated allowed browser origins | HTTP CORS and WebSocket origin checks |
| `JWT_SECRET` | Signs and verifies session tokens | Authentication |
| `JWT_EXPIRES_IN` | JWT lifetime | Optional; defaults to `1d` |
| `COOKIE_SAME_SITE` | Session-cookie SameSite policy | Optional; defaults to `lax` locally and `none` in production |
| `ADMIN_SECRET_CODE` | Shared code required for administrator registration | Administrator registration |
| `GMAIL_USER`, `GMAIL_PASS` | Gmail SMTP credentials for OTP email | Registration and password reset |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary account credentials | Notice image uploads |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push application key pair | Browser push delivery |
| `VAPID_SUBJECT` | Contact URI supplied to the Web Push provider | Optional; defaults to a NoticeSphere mailto address |

Keep all backend credentials private. The production cookie configuration uses `SameSite=None` and secure cookies by default; serve the frontend and API over HTTPS when using cross-origin cookies. Browser push also requires HTTPS outside localhost.

## Development commands

Run commands from the module directory:

| Module | Command | Purpose |
| --- | --- | --- |
| `Backend/` | `npm run dev` | Run the API with Node's watch mode |
| `Backend/` | `npm start` | Start the API |
| `Backend/` | `npx prisma generate` | Generate Prisma Client from the schema |
| `Backend/` | `npx prisma db push` | Synchronize the configured MongoDB schema |
| `Frontend/` | `npm run dev` | Start the Vite development server |
| `Frontend/` | `npm run build` | Create the frontend production bundle |
| `Frontend/` | `npm run preview` | Preview a previously created bundle locally |

The generated frontend bundle is written to `Frontend/dist/` and is not source-controlled.

## Roles and permissions

- **Student (`student`):** Views notices matching their configured audience and can use account, notice interaction, and notification features allowed by the API.
- **Teacher (`teacher`):** Can view campus notices. A teacher must be approved and enabled by an administrator before publishing notices.
- **Administrator (`admin`):** Manages student and teacher accounts, reviews teacher applications, views administrator insights, and has broader notice access.

Student registration includes campus-specific details such as registration number, department, session, and section. Administrator registration requires the configured `ADMIN_SECRET_CODE`. The precise actions are enforced by backend route middleware and controller checks; frontend route guards are not a substitute for server authorization.

## Security considerations

- Local credential files and uploaded files are excluded from Git. Use the example templates and generate fresh secrets for your own environment.
- Keep `JWT_SECRET`, `ADMIN_SECRET_CODE`, Gmail credentials, Cloudinary credentials, and the VAPID private key on the server only.
- Session cookies are HTTP-only. Configure secure production cookies and HTTPS when deploying across origins.
- The API restricts HTTP CORS and WebSocket connections to the configured `FRONTEND_URL` origins.
- Do not use real student or institutional data in an unreviewed deployment. Apply appropriate access control, data retention, and privacy requirements for your environment.
- The project uses third-party services and packages; review their security and licensing terms before production use.

## Implementation notes

- The Prisma datasource is MongoDB. The repository includes a Prisma schema, not a relational migration history.
- Email verification and password reset depend on working Gmail SMTP configuration.
- Notice image uploads depend on Cloudinary. The backend's `uploads/` location is for local temporary files and should not be committed.
- Browser push notifications require VAPID configuration, user permission, a service worker, and HTTPS in production; push is unavailable when server keys are not configured.
- Real-time events are delivered over the authenticated `/ws` WebSocket endpoint.
- There is no separate backend test script defined in `Backend/package.json`.
- No production deployment configuration or live preview URL is included in this repository.
- Images, icons, and other third-party materials may have separate rights and licenses. Check their terms before reusing them; the project license does not grant rights the project author does not own.

## License

Original project code is provided under the [MIT License](./LICENSE). Third-party materials remain subject to their own licenses and rights.
