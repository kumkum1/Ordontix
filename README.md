# DICOM CBCT Viewer MVP

A simple Next.js web application for viewing 3D CBCT scans in DICOM format. **View-only MVP** - no authentication, no annotations, DICOM only.

## Tech Stack

- Next.js 14 (App Router)
- TypeScript
- Tailwind CSS
- PostgreSQL + Prisma

## Setup

### Prerequisites

- Node.js 18+
- PostgreSQL database

### Installation

1. Install dependencies:
```bash
cd frontend
npm install
```

2. Set up environment variables:
```bash
# Create frontend/.env file
DATABASE_URL="postgresql://user:password@localhost:5432/cbct_scans?schema=public"
```

3. Set up the database:
```bash
npx prisma generate
npx prisma db push
```

4. Run the development server:
```bash
npm run dev
```

6. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Repository Layout

- `frontend/` - Next.js app, API routes, Prisma schema, and TypeScript code
- `backend/storage/` - runtime scan file storage
- `data/` - sample data assets
