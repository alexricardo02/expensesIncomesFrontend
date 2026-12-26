# 💰 Finance Tracker — Frontend

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)

A full-stack personal finance dashboard for tracking incomes and expenses. Built with Next.js, featuring JWT-based authentication, interactive charts, full transaction management, and a responsive mobile-first design.

![Overview](Overview.png)

🌍 **Live:** [expenses-incomes-frontend.vercel.app](https://expenses-incomes-frontend.vercel.app)  
🔗 **Backend API:** [finance-tracker-backend](https://github.com/alexricardo02/finance-tracker-backend)

---

## 📌 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Pages & Routes](#-pages--routes)
- [Setup & Installation](#-setup--installation)
- [Environment Variables](#-environment-variables)
- [Authentication & Backend Access](#-authentication--backend-access)
- [Tests & Checks](#-tests--checks)

---

## ✅ Features

- **JWT Authentication** — Login, register, password reset, and protected routes via Next.js middleware
- **Financial Dashboard** — Total balance, income, and expense summary cards with sparkline charts
- **Transaction Management** — Create, edit, delete, and filter transactions
- **Advanced Filtering** — Filter by type, category, date, and minimum amount
- **Interactive Charts** — Balance sparkline (Chart.js) and income vs expense pie chart
- **Statistics Page** — Visual breakdown of financial data
- **Responsive Design** — Mobile-first layout with separate views for desktop and mobile
- **Cookie-based session** — Tokens in HttpOnly cookies, refreshed automatically
- **Accurate totals** — Computed by the backend in your primary currency, over all transactions
- **Outage handling** — A clear message while the backend is down or starting, never empty data

---

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Charts | Chart.js + react-chartjs-2 |
| Icons | Lucide React |
| HTTP | Native `fetch` API |
| Auth | JWT in HttpOnly cookies, through a backend-for-frontend (BFF) proxy |
| Notifications | react-hot-toast |
| Tests | Vitest + Testing Library |
| Deployment | Vercel |

---

## 📁 Project Structure

```
app/
├── api/
│   ├── [...path]/route.ts      # BFF proxy: every browser request to the backend
│   └── backend-status/route.ts # Tells the outage screen whether the backend is up
├── components/
│   ├── DashboardKPIs.tsx       # Totals and comparison with last month
│   ├── BalanceChart.tsx        # Sparkline chart for dashboard
│   ├── TransactionList.tsx     # Mobile transaction list with accordion
│   ├── TransactionTable.tsx    # Desktop table with filters and CRUD
│   ├── LoadFailure.tsx         # What a server page shows when loading fails
│   └── LogoutButton.tsx        # Ends the session through the backend
├── login/, register/, forgot-password/, reset-password/
├── new-transaction/            # Create income or expense
├── edit-transactions/          # Full transaction management table
├── statistics/                 # Server component + charts
├── categories/, import/, settings/
├── unavailable/                # Shown while the backend is down or starting
├── layout.tsx                  # Root layout
├── page.tsx                    # Dashboard (Server Component)
└── globals.css
lib/
├── apiFetch.ts                 # fetch for client components, refreshes on a 401
├── serverFetch.ts              # fetch for server components, with retry
├── fetchAllPages.ts            # Follows the backend's pagination to the end
├── summary.ts                  # Types and calculations for /api/summary
├── serviceError.ts             # User-facing error messages
├── proxyHeaders.ts             # Identifies the client to the backend
└── i18n/                       # English, Spanish and German texts
middleware.ts                   # Route protection and session refresh
```

---

## 🗺 Pages & Routes

| Route | Description | Auth Required |
|---|---|---|
| `/login` | User login | No |
| `/register` | User registration | No |
| `/forgot-password` | Request a password reset email | No |
| `/reset-password` | Set a new password | No |
| `/` | Main dashboard | Yes |
| `/new-transaction` | Create income or expense | Yes |
| `/edit-transactions` | View, filter, edit, delete all transactions | Yes |
| `/statistics` | Totals and charts, with filters | Yes |
| `/categories` | Manage categories | Yes |
| `/import` | Import transactions from CSV | Yes |
| `/settings` | Primary currency, language and account | Yes |

---

## ⚙️ Setup & Installation

### Prerequisites
- Node.js 24
- A running instance of the [backend API](https://github.com/alexricardo02/finance-tracker-backend)

### 1. Clone the repository
```bash
git clone https://github.com/alexricardo02/expensesIncomesFrontend.git
cd expensesIncomesFrontend
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
Create a `.env.local` file in the root:
```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080/api
```

### 4. Run the development server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔐 Environment Variables

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Yes | Base URL of the backend API, including `/api` |
| `PROXY_SHARED_SECRET` | No | Secret shared with the backend, so that its rate limits apply to each user's IP. It must have the same value as the backend's `PROXY_SHARED_SECRET`. Without it, the backend cannot tell users apart by IP. |

`PROXY_SHARED_SECRET` is read on the server only. Never give it a `NEXT_PUBLIC_` name: those values end up in the browser's code.

---

## 🔒 Authentication & Backend Access

The browser never calls the backend directly and JavaScript never sees the tokens.

- **HttpOnly cookies** — The backend issues `auth_token` (15 minutes) and `refresh_token` as HttpOnly cookies. `js-cookie` only handles cookies without credentials: the user profile shown in the UI, the language and the theme.
- **BFF proxy** — Client components call `/api/...` on this app. `app/api/[...path]/route.ts` adds the access token as a `Bearer` header and forwards the request. If the backend cannot be reached, it answers 503 with a generic JSON message.
- **Client IP** — With `PROXY_SHARED_SECRET` set, the proxy and the middleware send the user's address in `X-Client-IP`. Whatever the browser sends under that name is dropped.
- **Refresh in the middleware** — When a page is requested with an expired access token, `middleware.ts` refreshes the session before the page renders. Only a 401 or 403 ends the session. If the backend is down, the cookies are kept and `/unavailable` is shown.
- **Refresh in the client** — The middleware does not run for `/api`, so `lib/apiFetch.ts` refreshes once on a 401 and repeats the request. Parallel requests share one refresh.

---

## 🧪 Tests & Checks

```bash
npm test                           # Unit and component tests (Vitest)
npm run lint
npx tsc --noEmit
npm run build
npm audit --audit-level=high
```

Tests live next to the code they cover, as `*.test.ts` or `*.test.tsx`. They replace `fetch`, so no backend is needed.

---

## 🔗 Related

- [Finance Tracker Backend](https://github.com/alexricardo02/finance-tracker-backend) — Spring Boot REST API

---

## 👤 Author

**Alex Brinckmann**


