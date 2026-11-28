# Tenantly — Multi-Tenant Task Management Platform

Tenantly is a secure, full-stack multi-tenant task management application built with Node.js, Express, PostgreSQL, and React. It features robust tenant isolation, Role-Based Access Control (RBAC), and comprehensive audit logging.

## 🚀 Getting Started

### Prerequisites
- Docker & Docker Compose v2.24+
- Node.js 20+ (for local development)

### 🐳 Running with Docker (Recommended)
The simplest way to get the entire stack running is via Docker Compose:

```bash
# Copy environment variables, then set JWT_SECRET in .env
cp .env.example .env

# Start the services
docker compose up --build
```
The application will be available at:
- **Frontend**: http://localhost:3000
- **API Server**: http://localhost:5005/api
- **API Health**: http://localhost:5005/api/health

On first start, Postgres runs every top-level `db/*.sql` file in name order (currently just `db/01_schema.sql`). To start over with an empty database, run `docker compose down -v`.

**Upgrading a database created by an older version?** Fresh installs don't need this. Run the migrations in order:

```bash
docker exec -i tenantly_postgres psql -U postgres -d taskmanager < db/migrations/001_upgrade_existing_db.sql
docker exec -i tenantly_postgres psql -U postgres -d taskmanager < db/migrations/002_add_token_version.sql
```

### 💻 Running Locally without Docker
You need PostgreSQL running locally. Redis is optional. Create the schema with `psql -d taskmanager -f db/01_schema.sql`, then set `DATABASE_URL` (and optionally `REDIS_URL`) in `server/.env` or the root `.env`.

**Server:**
```bash
cd server
npm install
npm run dev
```

**Client:**
```bash
cd client
npm install
npm run dev
```

### ⚙️ Configuration
All settings are documented in [`.env.example`](.env.example). Only `JWT_SECRET` is required. Set `DATABASE_URL` too when you run without Docker.

- **Google sign-in** is optional. Leave `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` empty and the button is hidden. To enable it, register `GOOGLE_CALLBACK_URL` (default `http://localhost:5005/api/auth/google/callback`) as a redirect URI in Google Cloud Console.
- **Redis** is optional; the server runs fine without it on a single instance.
- **Session cookies**: the default `SameSite=Lax` cookie works when the client and API are on the same site, such as `localhost:3000` and `localhost:5005`, or `app.example.com` and `api.example.com`. If they're on unrelated domains, set `COOKIE_SAMESITE=none`, which requires HTTPS.
- **Production client build**: Vite bakes the API URL into the build, so pass it as a build argument:
  `docker build --target production --build-arg VITE_API_URL=https://api.example.com/api ./client`

## ☁️ Deploying to Render
[`render.yaml`](render.yaml) is a Render Blueprint for one free web service plus one free Postgres database:

1. In the Render dashboard, choose **New → Blueprint** and pick this repository.
2. When prompted, set `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD`. These create the first platform admin on the first start. Organizations then sign up from the site.
3. Click **Apply**. Render builds the React app, then starts the API, which creates the database schema on first boot and serves the app from the same URL. `JWT_SECRET` is generated for you.

Every push to `main` redeploys automatically.

**Free plan limits:**
- The service sleeps after about 15 minutes idle, so the first request after that takes around a minute.
- The free database expires after 30 days.
- Uploaded attachments are lost on each redeploy. Use a paid disk or object storage for real use.

## 📑 Seeding the Database
To populate the database with sample organizations, users, and tasks, run the seed script from the API container. **This deletes all existing data.**

```bash
docker exec -it tenantly_api node seed.js
```

| Email | Password | Role |
| :--- | :--- | :--- |
| `superadmin@tenantly.local` | `superadmin123` (or `SEED_SUPERADMIN_PASSWORD`) | super_admin |
| `alice@acme.com` | `password123` | admin (Acme Corp) |
| `bob@acme.com` | `password123` | member (Acme Corp) |
| `carol@acme.com` | `password123` | viewer (Acme Corp) |
| `dave@globex.com` | `password123` | admin (Globex Inc) |
| `eve@globex.com` | `password123` | member (Globex Inc) |

To reset a password:

```bash
docker exec -it tenantly_api node scripts/reset-password.js alice@acme.com "new-password"
```

## 🧪 Tests & CI
GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push to `main` and on every pull request. It runs ESLint on both packages, the API tests against Postgres 16, and the client production build.

Locally, run `npm run lint` in `server/` or `client/`.

The API test suite runs against a real PostgreSQL database. Point it at an **empty, disposable** database: it creates the schema and deletes data.

```bash
cd server
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/taskmanager_test npm test
```

The suite covers tenant isolation, role checks, privilege escalation, attachment access, cookie sessions (refresh, logout, revocation, CSRF), and account lifecycle. If `TEST_DATABASE_URL` isn't set, the database tests are skipped.

## 🔒 API Endpoints & RBAC

Sessions use two **httpOnly cookies**, so page JavaScript can never read the tokens:

- `access_token`: lasts 15 minutes and is sent with every request.
- `refresh_token`: lasts 7 days and is only sent to `/api/auth`. The client swaps it for a new access token automatically through `POST /api/auth/refresh`.

Every request that changes data must include the header `X-Requested-With: XMLHttpRequest`, which protects against cross-site request forgery (CSRF).

Tokens only identify the user. Role and organization are re-read from the database on every request, so a role change or deletion takes effect immediately. **Sign out everywhere** (or a password reset) increments the user's `token_version`, which revokes every token already issued.

| Method | Path | Required Role | Description |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/health` | Public | Health status check |
| **POST** | `/api/auth/register` | Public | Register new org + admin user |
| **POST** | `/api/auth/login` | Public | Login with email + password (sets session cookies) |
| **POST** | `/api/auth/refresh` | Refresh cookie | New access token |
| **POST** | `/api/auth/logout` | Public | Sign out this browser |
| **POST** | `/api/auth/logout-all` | All Roles | Sign out every device (revokes all tokens) |
| **GET** | `/api/auth/providers` | Public | Which sign-in providers are enabled |
| **GET** | `/api/auth/google` | Public | Start Google sign-in (if configured) |
| **GET** | `/api/auth/me` | All Roles | Current user |
| **GET** | `/api/tasks` | All Roles | Admins: all org tasks. Others: tasks they created or are assigned |
| **POST** | `/api/tasks` | Admin, Member | Create a new task (assignee must be in your org) |
| **PUT** | `/api/tasks/:id` | Admin, Member* | Update a task (*creator: any field; assignee: status only) |
| **DELETE** | `/api/tasks/:id` | Admin, Member* | Delete a task (*creator only if Member) |
| **GET** | `/api/tasks/:id/attachments/:file` | Anyone who can see the task | Download an attachment |
| **GET** | `/api/orgs/members` | Admin, Member | List org users (members get id/name/email only) |
| **POST** | `/api/orgs/invite` | Admin | Create a user in the organization (`admin`, `member` or `viewer`) |
| **PATCH** | `/api/orgs/members/:id` | Admin | Update a member's name, email or role |
| **PATCH** | `/api/orgs/members/:id/role` | Admin | Update a member's role |
| **DELETE** | `/api/orgs/members/:id` | Admin | Remove a member |
| **GET** | `/api/audit` | Admin | View organization audit trail |
| **GET** | `/api/admin/*`, `/api/superaudit/*`, `/api/superadmin/*` | Super Admin | Platform-wide stats, tenants and security logs |

Tenant admins can't grant `super_admin`, change their own role, or modify a super admin. The platform super admin role is only created by `seed.js` or directly in the database.


## 🛠️ Tech Stack

### Frontend
- **Framework**: React 18+ with Vite
- **Data Fetching**: TanStack Query (React Query)
- **Form Handling**: React Hook Form
- **Routing**: React Router DOM v6
- **Real-time Updates**: Socket.io-client
- **Styling**: Vanilla CSS (utility classes in `src/index.css`)
- **Date Utilities**: date-fns, React Datepicker

### Backend
- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: PostgreSQL
- **Caching**: Redis (via ioredis, optional)
- **Authentication**: JWT in httpOnly cookies (access + refresh), Passport.js (Local, Google OAuth 2.0)
- **Security**: Helmet, Express Rate Limit, bcryptjs
- **File Uploads**: Multer
- **Real-time**: Socket.io

### Infrastructure
- **Containerization**: Docker & Docker Compose
- **Database Migration/Seeding**: SQL scripts in `db/` and Node scripts

## 🛡️ Key Security Features
- **Tenant Isolation**: Every query is scoped by `org_id` from the authenticated user, task assignees must belong to the same organization, and attachments are served only after the same checks.
- **RBAC (Role-Based Access Control)**: Admin, Member and Viewer permissions are enforced in the API, not just hidden in the UI.
- **Auditing**: An append-only audit trail records logins, task changes and user management per tenant. A separate platform log goes only to super admins.
- **Password Hashing**: `bcryptjs` with 12 salt rounds. Passwords must be at least 8 characters.
- **Rate Limiting**: A strict limit on auth endpoints and a global limit on everything else.
- **Secure Headers**: Implemented via `helmet` to mitigate common web vulnerabilities.
- **Safe Uploads**: Only PDF, Excel and image files are accepted, checked by both MIME type and extension. Files are stored under random names, and the API never serves them as static files.
- **Cookie sessions**: tokens are stored in httpOnly cookies that JavaScript can't read. Access tokens last 15 minutes, and sessions can be revoked server-side. Data-changing requests need a CSRF header, and Google sign-in sets the cookies directly, so a token never appears in a URL.

## 🌟 Advanced Features
- **Real-time Notifications**: Instant dashboard updates via WebSockets when tasks are assigned or updated.
- **Multi-Tenant Super Admin**: Global visibility for platform administrators across all organizations.
- **Dynamic Task Assignment**: Assign tasks to specific members with deadlines and file attachments.
- **Organization Management**: Admins can invite members, manage roles, and monitor organization-specific logs.
- **Responsive Dashboard**: Modern, clean UI built for high productivity and ease of use.
