# Instagram Following Manager

A tool to analyze and manage your Instagram following list. Review who you follow, see their stats, and decide who to keep or remove.

![Dashboard Screenshot](image.png)

## Features

-   📊 Parse your Instagram data export to list all accounts you follow
-   🔍 Fetch profile data (followers, bio, profile picture) from Instagram
-   💾 Store everything in a local SQLite database
-   🌐 Web dashboard to review and manage your following list
-   ✅ Mark accounts as "keep" or "remove"
-   📥 Download profile pictures locally
-   🔄 Sortable columns and search functionality

## Prerequisites

-   [Bun](https://bun.sh/) runtime (v1.0+)
-   Your Instagram data export

## How to Request Your Instagram Data

1. Open Instagram on your phone or go to [instagram.com](https://instagram.com)
2. Go to **Settings** → **Accounts Center** → **Your information and permissions**
3. Click on **Download your information**
4. Select **Download or transfer information**
5. Choose your Instagram account
6. Select **Some of your information**
7. Check at least **Followers and following** (you can select all if you want)
8. Choose format: **JSON** (important!)
9. Choose quality: **High** (for profile pictures)
10. Click **Create files**
11. Wait for Instagram to prepare your data (can take a few hours to a few days)
12. Download the ZIP file when ready and extract it

## Installation

1. Extract your Instagram data export to a folder
2. Clone or copy this project's scripts into that folder:

    - `analyze_following.js`
    - `server.js`
    - `review.js`
    - `download_avatars.js`

3. Install Bun if you haven't already:

```bash
curl -fsSL https://bun.sh/install | bash
```

## Usage

### 1. Analyze your following list

First, run the analyzer to parse your Instagram export and optionally fetch profile data:

```bash
bun run analyze_following.js
```

To fetch detailed profile info (followers, bio, etc.), you need your Instagram session cookie:

1. Open Instagram in your browser and log in
2. Open Developer Tools (F12) → Application → Cookies
3. Find the cookie named `sessionid` and copy its value
4. Run with the session ID:

```bash
IG_SESSION_ID="your_session_id_here" bun run analyze_following.js
```

**Note:** Instagram has strict rate limits. The script will automatically pause and resume. You can stop (Ctrl+C) and resume later - progress is saved.

### 2. Download avatars (optional)

To download profile pictures for already-fetched profiles:

```bash
bun run download_avatars.js
```

### 3. Start the web dashboard

```bash
bun run server.js
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 4. Review your following

Use the web dashboard to:

-   View all accounts you follow
-   Sort by username, followers, following, posts, etc.
-   Filter by status (keep, remove, pending)
-   Search by username or bio
-   Click "Keep" or "Remove" for each account
-   Use mass actions to manage multiple accounts at once

### CLI Review (alternative)

You can also use the command-line review tool:

```bash
bun run review.js
```

Commands:

-   `list` - List profiles by status
-   `review` - Interactive review mode
-   `search <query>` - Search profiles
-   `stats` - Show statistics
-   `export` - Export decisions to CSV
-   `open <username>` - Open profile in browser
-   `keep <username>` - Mark as keep
-   `remove <username>` - Mark as remove
-   `reset <username>` - Reset decision

## Project Structure

```
├── analyze_following.js    # Main script to parse export & fetch data
├── server.js               # Web dashboard server
├── review.js               # CLI review tool
├── download_avatars.js     # Download profile pictures
├── following.db            # SQLite database (generated)
├── avatars/                # Downloaded profile pictures (generated)
└── connections/
    └── followers_and_following/
        └── following.json  # Your Instagram export data
```

## Database Schema

The `following.db` SQLite database contains a `profiles` table with:

| Column          | Type    | Description                          |
| --------------- | ------- | ------------------------------------ |
| username        | TEXT    | Instagram username (primary key)     |
| full_name       | TEXT    | Display name                         |
| bio             | TEXT    | Profile biography                    |
| profile_pic_url | TEXT    | URL to profile picture               |
| local_avatar    | TEXT    | Local filename of downloaded avatar  |
| followers       | INTEGER | Number of followers                  |
| following       | INTEGER | Number of following                  |
| posts           | INTEGER | Number of posts                      |
| is_private      | INTEGER | 1 if private account                 |
| is_verified     | INTEGER | 1 if verified account                |
| followed_at     | TEXT    | When you followed them               |
| fetched_at      | INTEGER | When data was last fetched           |
| keep            | INTEGER | 1 = keep, 0 = remove, NULL = pending |
| notes           | TEXT    | Your personal notes                  |

## Rate Limiting

Instagram has strict rate limits. The script handles this by:

-   Adding random delays between requests (10-30 seconds)
-   Waiting 15-30 minutes when rate limited
-   Saving progress automatically so you can resume later

**Tips to avoid rate limiting:**

-   Don't run the script too frequently
-   Wait a few hours between sessions
-   Use a fresh session cookie if you get blocked

## License

MIT License - see [LICENSE](LICENSE) file.

## Author

Gregoire Becue - 2026
