import { readFileSync, existsSync, mkdirSync } from 'fs';
import { Database } from 'bun:sqlite';

// Create avatars directory
const AVATARS_DIR = './avatars';
if (!existsSync(AVATARS_DIR)) {
	mkdirSync(AVATARS_DIR, { recursive: true });
}

// Initialize SQLite database
const db = new Database('./following.db');
db.run(`
	CREATE TABLE IF NOT EXISTS profiles (
		username TEXT PRIMARY KEY,
		full_name TEXT,
		bio TEXT,
		profile_pic_url TEXT,
		followers INTEGER,
		following INTEGER,
		posts INTEGER,
		is_private INTEGER,
		is_verified INTEGER,
		followed_at TEXT,
		fetched_at INTEGER,
		keep INTEGER DEFAULT NULL,
		notes TEXT,
		local_avatar TEXT
	)
`);

// Add local_avatar column if it doesn't exist (for existing DBs)
try {
	db.run(`ALTER TABLE profiles ADD COLUMN local_avatar TEXT`);
} catch (e) {
	// Column already exists
}

// Read the following data
const followingPath = './connections/followers_and_following/following.json';
const followingData = JSON.parse(readFileSync(followingPath, 'utf-8'));

const following = followingData.relationships_following;

// Parse accounts
const accounts = following.map((account) => ({
	username: account.title,
	url:
		account.string_list_data[0]?.href ||
		`https://www.instagram.com/${account.title}/`,
	followedAt: new Date(account.string_list_data[0]?.timestamp * 1000),
}));

// Check for --force flag
const forceRefetch = process.argv.includes('--force');

// Check which profiles need fetching:
// - Not in DB, OR
// - Fetched more than 7 days ago, OR
// - Has no data (followers is NULL) and not fetched in last hour
const stmt = db.prepare(
	'SELECT username, fetched_at, followers FROM profiles WHERE username = ?'
);
const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
const oneHourAgo = Date.now() - 60 * 60 * 1000;

const accountsToFetch = accounts.filter((acc) => {
	if (forceRefetch) return true;
	const row = stmt.get(acc.username);
	if (!row) return true; // Not in DB
	if (row.fetched_at < sevenDaysAgo) return true; // Old data
	if (row.followers === null && row.fetched_at < oneHourAgo) return true; // Failed fetch, retry after 1h
	return false;
});

console.log(`\n📊 Instagram Following Analysis`);
console.log(`================================`);
console.log(`Total accounts you follow: ${accounts.length}`);
console.log(
	`Already cached (with data): ${accounts.length - accountsToFetch.length}`
);
console.log(`To fetch: ${accountsToFetch.length}\n`);

// Check for session cookie
const SESSION_ID = process.env.IG_SESSION_ID || '';
if (!SESSION_ID) {
	console.log(`⚠️  No Instagram session ID found!`);
	console.log(
		`   To fetch profile data, you need to provide your session cookie.`
	);
	console.log(`\n   How to get it:`);
	console.log(`   1. Open Instagram in your browser and log in`);
	console.log(`   2. Open Developer Tools (F12) → Application → Cookies`);
	console.log(`   3. Find the cookie named "sessionid" and copy its value`);
	console.log(
		`   4. Run: IG_SESSION_ID="your_session_id" bun run analyze_following.js\n`
	);
}

// Function to fetch profile info from Instagram
async function fetchProfileInfo(username) {
	try {
		const url = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${username}`;
		const headers = {
			'User-Agent':
				'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
			'X-IG-App-ID': '936619743392459',
			'X-IG-WWW-Claim': '0',
			'X-Requested-With': 'XMLHttpRequest',
			Accept: '*/*',
			'Accept-Language': 'en-US,en;q=0.9',
			'Sec-Fetch-Dest': 'empty',
			'Sec-Fetch-Mode': 'cors',
			'Sec-Fetch-Site': 'same-origin',
			Referer: `https://www.instagram.com/${username}/`,
			Origin: 'https://www.instagram.com',
		};

		if (SESSION_ID) {
			headers['Cookie'] = `sessionid=${SESSION_ID}; ds_user_id=${
				SESSION_ID.split('%3A')[0]
			}`;
		}

		const response = await fetch(url, {
			headers,
			redirect: 'manual', // Don't follow redirects
		});

		// If redirected, session is probably invalid
		if (response.status >= 300 && response.status < 400) {
			return null;
		}

		if (response.status === 429) {
			const waitMin = 15 + Math.floor(Math.random() * 15); // 15-30 minutes
			console.log(`\n⚠️  Rate limited! Waiting ${waitMin} minutes...`);
			await Bun.sleep(waitMin * 60 * 1000);
			return fetchProfileInfo(username);
		}

		if (!response.ok) {
			return null;
		}

		const data = await response.json();
		const user = data?.data?.user;

		if (!user) return null;

		return {
			full_name: user.full_name || '',
			bio: user.biography || '',
			profile_pic_url:
				user.profile_pic_url_hd || user.profile_pic_url || '',
			followers: user.edge_followed_by?.count ?? 0,
			following: user.edge_follow?.count ?? 0,
			posts: user.edge_owner_to_timeline_media?.count ?? 0,
			is_private: user.is_private ? 1 : 0,
			is_verified: user.is_verified ? 1 : 0,
		};
	} catch (error) {
		// Silently fail, don't spam console
		return null;
	}
}

// Alternative: Fetch from profile page HTML (fallback method)
async function fetchProfileFromHTML(username) {
	try {
		const url = `https://www.instagram.com/${username}/`;
		const response = await fetch(url, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
				'Accept-Language': 'en-US,en;q=0.9',
				Cookie: SESSION_ID ? `sessionid=${SESSION_ID}` : '',
			},
			redirect: 'manual',
		});

		if (!response.ok && response.status !== 200) {
			return null;
		}

		const html = await response.text();

		// Extract JSON data from the page
		const match = html.match(/"user":\s*({[^}]+edge_followed_by[^}]+})/);
		if (match) {
			const userJson = match[1];
			const followersMatch = userJson.match(
				/"edge_followed_by":\s*{\s*"count":\s*(\d+)/
			);
			const followers = followersMatch
				? parseInt(followersMatch[1])
				: null;
			return { followers };
		}

		return null;
	} catch (error) {
		return null;
	}
}

// Function to download avatar image
async function downloadAvatar(username, url) {
	if (!url) return null;
	try {
		const response = await fetch(url, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				Referer: 'https://www.instagram.com/',
			},
		});

		if (!response.ok) return null;

		const contentType = response.headers.get('content-type') || '';
		let ext = 'jpg';
		if (contentType.includes('png')) ext = 'png';
		else if (contentType.includes('webp')) ext = 'webp';

		const buffer = await response.arrayBuffer();
		const filename = `${username}.${ext}`;
		const filepath = `${AVATARS_DIR}/${filename}`;

		await Bun.write(filepath, buffer);
		return filename;
	} catch (error) {
		return null;
	}
}

// Prepare insert statement
const insertStmt = db.prepare(`
	INSERT OR REPLACE INTO profiles
	(username, full_name, bio, profile_pic_url, followers, following, posts, is_private, is_verified, followed_at, fetched_at, keep, notes, local_avatar)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
		COALESCE((SELECT keep FROM profiles WHERE username = ?), NULL),
		COALESCE((SELECT notes FROM profiles WHERE username = ?), NULL),
		?
	)
`);

// Function to format follower count
function formatCount(num) {
	if (num === null || num === undefined) return 'N/A';
	if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
	if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
	return num.toString();
}

// Random delay between min and max seconds
function randomDelay(minSec, maxSec) {
	const ms = (Math.random() * (maxSec - minSec) + minSec) * 1000;
	return Bun.sleep(ms);
}

if (accountsToFetch.length > 0) {
	console.log(`🔄 Fetching profile info (this will take a LONG time)...`);
	console.log(
		`   Instagram has strict rate limits. Expected time: ~${Math.round(
			(accountsToFetch.length * 20) / 60
		)} minutes`
	);
	console.log(
		`   Progress is saved automatically. You can stop (Ctrl+C) and resume later.\n`
	);

	// Initial warmup delay to appear more human
	console.log(`⏳ Starting in 10 seconds (warmup delay)...`);
	await Bun.sleep(10000);

	// Fetch ONE at a time with random delays to avoid detection
	let fetched = 0;
	let failed = 0;
	let rateLimitHits = 0;
	let consecutiveFails = 0;

	for (let i = 0; i < accountsToFetch.length; i++) {
		const acc = accountsToFetch[i];

		const info = await fetchProfileInfo(acc.username);
		if (info) {
			// Download avatar
			const localAvatar = await downloadAvatar(
				acc.username,
				info.profile_pic_url
			);

			insertStmt.run(
				acc.username,
				info.full_name,
				info.bio,
				info.profile_pic_url,
				info.followers,
				info.following,
				info.posts,
				info.is_private,
				info.is_verified,
				acc.followedAt.toISOString(),
				Date.now(),
				acc.username,
				acc.username,
				localAvatar
			);
			fetched++;
			rateLimitHits = 0; // Reset on success
			consecutiveFails = 0;
		} else {
			// Still insert basic info for accounts that couldn't be fetched
			insertStmt.run(
				acc.username,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				null,
				acc.followedAt.toISOString(),
				Date.now(),
				acc.username,
				acc.username,
				null
			);
			failed++;
			consecutiveFails++;

			// If too many consecutive failures, take a longer break
			if (consecutiveFails >= 5) {
				console.log(
					`\n⚠️  ${consecutiveFails} consecutive failures. Taking a 5 minute break...`
				);
				await Bun.sleep(5 * 60 * 1000);
				consecutiveFails = 0;
			}
		}

		const progress = i + 1;
		process.stdout.write(
			`\r📥 Progress: ${progress}/${accountsToFetch.length} (${Math.round(
				(progress / accountsToFetch.length) * 100
			)}%) | ✅ ${fetched} | ❌ ${failed}`
		);

		// Random delay between 10-30 seconds to avoid rate limiting
		if (i < accountsToFetch.length - 1) {
			await randomDelay(10, 30);
		}
	}

	console.log('\n\n✅ Fetching complete!\n');
} else {
	console.log('✅ All profiles already cached!\n');
}

// Get stats from database
const stats = db
	.query(
		`
	SELECT
		COUNT(*) as total,
		COUNT(CASE WHEN followers IS NOT NULL THEN 1 END) as fetched,
		SUM(COALESCE(followers, 0)) as total_followers,
		AVG(CASE WHEN followers IS NOT NULL THEN followers END) as avg_followers,
		COUNT(CASE WHEN is_verified = 1 THEN 1 END) as verified,
		COUNT(CASE WHEN is_private = 1 THEN 1 END) as private_accounts
	FROM profiles
`
	)
	.get();

// Sort by followers (highest first)
const topAccounts = db
	.query(
		`
	SELECT username, full_name, followers, bio
	FROM profiles
	WHERE followers IS NOT NULL
	ORDER BY followers DESC
	LIMIT 20
`
	)
	.all();

const bottomAccounts = db
	.query(
		`
	SELECT username, full_name, followers, bio
	FROM profiles
	WHERE followers IS NOT NULL
	ORDER BY followers ASC
	LIMIT 20
`
	)
	.all();

console.log(`🏆 Top 20 accounts by followers:`);
console.log(`--------------------------------`);
topAccounts.forEach((acc, i) => {
	const bio = acc.bio
		? acc.bio.substring(0, 40).replace(/\n/g, ' ') + '...'
		: '';
	console.log(
		`${String(i + 1).padStart(2)}. @${acc.username.padEnd(
			25
		)} ${formatCount(acc.followers).padStart(8)} | ${bio}`
	);
});

console.log(`\n📉 Bottom 20 accounts by followers:`);
console.log(`-----------------------------------`);
bottomAccounts.forEach((acc, i) => {
	const bio = acc.bio
		? acc.bio.substring(0, 40).replace(/\n/g, ' ') + '...'
		: '';
	console.log(
		`${String(i + 1).padStart(2)}. @${acc.username.padEnd(
			25
		)} ${formatCount(acc.followers).padStart(8)} | ${bio}`
	);
});

console.log(`\n📈 Statistics:`);
console.log(`--------------`);
console.log(`Total profiles: ${stats.total}`);
console.log(`Successfully fetched: ${stats.fetched}`);
console.log(`Verified accounts: ${stats.verified}`);
console.log(`Private accounts: ${stats.private_accounts}`);
console.log(
	`Total followers (combined): ${formatCount(stats.total_followers)}`
);
console.log(
	`Average followers: ${formatCount(Math.round(stats.avg_followers))}`
);

console.log(`\n💾 Database saved to: following.db`);
console.log(`\nTo review accounts, you can use:`);
console.log(`  bun run review.js          - Interactive review tool`);
console.log(`  sqlite3 following.db       - Direct SQL queries`);

db.close();
