# Social Connect Frontend

Modern web application for managing social media content across multiple platforms.

## Tech Stack

- **Framework**: Next.js 15.1.3 (App Router)
- **Language**: TypeScript 5.7.2
- **Styling**: Tailwind CSS 3.4.15
- **State Management**: React Query 5.62.7
- **UI Components**: Radix UI
- **Date Handling**: date-fns

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- Backend API running at `http://localhost:3000`

### Installation

```bash
npm install
```

### Environment Setup

Create `.env.local`:

```
NEXT_PUBLIC_API_URL=http://localhost:3000/api/v1
```

### Development

```bash
npm run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser.

### Build

```bash
npm run build
npm start
```

## Project Structure

```
app/
├── auth/          # Authentication pages (login, register)
├── dashboard/     # Protected dashboard routes
│   ├── content/   # Content management
│   ├── accounts/  # Social account connections
│   └── analytics/ # Performance analytics
├── layout.tsx     # Root layout with providers
└── page.tsx       # Landing page

components/
├── ui/            # Reusable UI components
└── providers/     # React context providers

lib/
├── api/           # API client and endpoints
└── auth/          # Session management

types/
└── api.ts         # TypeScript API types
```

## Features

### Implemented
- ✅ User registration and login
- ✅ Protected routes with authentication guard
- ✅ Content CRUD operations
- ✅ Content status management (draft/scheduled/published)
- ✅ Workspace-aware navigation
- ✅ Session management
- ✅ Error handling and loading states

### Coming Soon
- ⏳ Social account connections (Facebook, Instagram)
- ⏳ Media upload and management
- ⏳ Content scheduling
- ⏳ Publishing to social platforms
- ⏳ Comments management
- ⏳ Analytics dashboard
- ⏳ Ads monitoring

## API Integration

All API calls go through the centralized client at `lib/api/client.ts`. The backend enforces workspace isolation - the frontend never sends workspace ID for authorization.

Authentication token is stored in localStorage and automatically attached to authenticated requests.

## Security

- No secrets in client code
- JWT tokens stored in localStorage (httpOnly cookies in production)
- Workspace authorization handled server-side
- All user input validated client and server-side
