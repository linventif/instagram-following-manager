import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'fs';

// Create avatars directory
const AVATARS_DIR = './avatars';
if (!existsSync(AVATARS_DIR)) {
	mkdirSync(AVATARS_DIR, { recursive: true });
}

// Open database
const db = new Database('./following.db');

// Add local_avatar column if it doesn't exist
try {
	db.run(`ALTER TABLE profiles ADD COLUMN local_avatar TEXT`);
	console.log('✅ Added local_avatar column to database');
} catch (e) {
	// Column already exists
}

// Get all profiles with a profile_pic_url but no local avatar
const profiles = db
	.query(
		`SELECT username, profile_pic_url FROM profiles 
		 WHERE profile_pic_url IS NOT NULL 
		 AND profile_pic_url != ''
		 AND (local_avatar IS NULL OR local_avatar = '')`
	)
	.all();

console.log(`\n🖼️  Avatar Downloader`);
console.log(`====================`);
console.log(`Profiles with URLs to download: ${profiles.length}\n`);

if (profiles.length === 0) {
	console.log('✅ All avatars already downloaded!');
	process.exit(0);
}

// Download function
async function downloadAvatar(username, url) {
	try {
		const response = await fetch(url, {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				Referer: 'https://www.instagram.com/',
			},
		});

		if (!response.ok) {
			return null;
		}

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

// Update statement
const updateStmt = db.prepare(
	'UPDATE profiles SET local_avatar = ? WHERE username = ?'
);

let downloaded = 0;
let failed = 0;

console.log('📥 Downloading avatars...\n');

for (let i = 0; i < profiles.length; i++) {
	const { username, profile_pic_url } = profiles[i];

	const filename = await downloadAvatar(username, profile_pic_url);

	if (filename) {
		updateStmt.run(filename, username);
		downloaded++;
	} else {
		failed++;
	}

	const progress = i + 1;
	process.stdout.write(
		`\r📥 Progress: ${progress}/${profiles.length} (${Math.round(
			(progress / profiles.length) * 100
		)}%) | ✅ ${downloaded} | ❌ ${failed}`
	);

	// Small delay to avoid hammering the CDN
	if (i < profiles.length - 1) {
		await Bun.sleep(100 + Math.random() * 200);
	}
}

console.log(`\n\n✅ Done!`);
console.log(`   Downloaded: ${downloaded}`);
console.log(`   Failed: ${failed}`);
console.log(`   Saved to: ${AVATARS_DIR}/`);
