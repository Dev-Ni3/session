# MoneySign®
MoneySign® represents your financial personality

<div style="display: flex; flex-wrap: wrap; gap: 10px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/turtle.svg" alt="Vigilant Turtle" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/horse.svg" alt="Persistent Horse" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/eagle.svg" alt="Far-sighted Eagle" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/lion.svg" alt="Opportunistic Lion" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/elephant.svg" alt="Virtuous Elephant" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/whale.svg" alt="Enlightened Whale" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/tiger.svg" alt="Tactical Tiger" style="width: 200px; height: 150px;">
  <img src="https://moneysign.s3.ap-south-1.amazonaws.com/Moneysign_SDK/shark.svg" alt="Stealthy Shark" style="width: 200px; height: 150px;">
</div>

## Table of Contents

- [Introduction](#introduction)
- [Prerequisites](#prerequisites)
- [Technology Used](#technology-used)
- [Installation](#installation)
- [Tasks](#tasks)
- [Contributing](#contributing)

## Introduction

We designed the MoneySign® framework as a tool for you to recognise your financial disposition. Our in-depth assessment seeks to understand the way you deal with money — your propensity for risk, how you save and invest, your priorities, and so on — which in turn helps us guide you better.

## Prerequisites

Prerequisites for running the project:

- Node.js (version 16.x or higher)
- npm (version 6.x or higher)
- NestJS CLI

## Technology Used

Main technologies and tools used in the project.

- Backend: NestJS
- Database: Postgresql, Drizzle ORM
- Other: Docker, TypeScript, etc.

## Installation

Provide step-by-step instructions on how to install your project.

```bash
# Clone the repository
git clone https://github.com/1-Fin/MSV2.git

# Navigate to the project directory
cd MSV2

# Install dependencies
npm install

# Start the development server
npm run start:dev
```

## Tasks

The Tasks screen is at `/tasks` and its API is under `/api/tasks`. The API is in `src/tasks` and the screen is in `web`.

For features, API reference and design notes, see [docs/tasks.md](docs/tasks.md).

Set these in the environment or in a `.env` file, which git ignores:

| Variable            | Purpose                                                              |
| ------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`      | PostgreSQL 13 or later                                               |
| `JWT_SECRET`        | Checks sign-in tokens signed with HS256                              |
| `JWT_PUBLIC_KEY`    | Use instead of `JWT_SECRET` for tokens signed with RS256 or ES256    |
| `JWT_USER_ID_CLAIM` | The token claim that holds the user's UUID. Defaults to `sub`        |
| `JWT_COOKIE`        | The cookie that holds the token in browsers. Defaults to `access_token` |
| `PORT`              | Defaults to `3000`                                                   |

This app does not sign users in. The sign-in service must issue the token, as an `Authorization: Bearer` header or an HttpOnly cookie.

```bash
npm run db:migrate   # Create or update the tasks table
npm run build:web    # Build the screen, which needs Node.js 20.19 or later
npm run start:dev
```

To try it locally, create a token with your `JWT_SECRET`, then run `document.cookie = 'access_token=TOKEN; path=/'` in the browser console on `/tasks`:

```bash
node -e "console.log(require('jsonwebtoken').sign({ sub: crypto.randomUUID() }, process.env.JWT_SECRET))"
```

The API and browser tests need an empty test database. The browser tests use Google Chrome and the built app:

```bash
TEST_DATABASE_URL=postgres://localhost/tasks_test npm run test:e2e
npm --prefix web test
npm run build && TEST_DATABASE_URL=postgres://localhost/tasks_test npm --prefix web run test:browser
```

## Contributing
How others can contribute in this project. Include guidelines for submitting issues and pull requests.

- Fork the repository
- Create a new branch (`git checkout -b feature-branch`)
- Make your changes
- Commit your changes (`git commit -m 'Add new feature'`)
- Push to the branch (`git push origin feature-branch`)
- Create a new Pull Request

