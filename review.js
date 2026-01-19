import { Database } from 'bun:sqlite';
import * as readline from 'readline';

const db = new Database('./following.db');

// Function to format follower count
function formatCount(num) {
	if (num === null || num === undefined) return 'N/A';
	if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
	if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
	return num.toString();
}

// Get summary stats
const stats = db
	.query(
		`
	SELECT 
		COUNT(*) as total,
		COUNT(CASE WHEN keep = 1 THEN 1 END) as kept,
		COUNT(CASE WHEN keep = 0 THEN 1 END) as removed,
		COUNT(CASE WHEN keep IS NULL THEN 1 END) as pending
	FROM profiles
`
	)
	.get();

console.log(`\n📊 Review Progress`);
console.log(`==================`);
console.log(
	`Total: ${stats.total} | ✅ Keep: ${stats.kept} | ❌ Remove: ${stats.removed} | ⏳ Pending: ${stats.pending}\n`
);

// Parse command line args
const args = process.argv.slice(2);
const command = args[0];

if (!command || command === 'help') {
	console.log(`Usage: bun run review.js <command>\n`);
	console.log(`Commands:`);
	console.log(
		`  list [filter]     - List accounts (all/keep/remove/pending)`
	);
	console.log(
		`  review            - Start interactive review of pending accounts`
	);
	console.log(`  search <query>    - Search accounts by username or bio`);
	console.log(`  stats             - Show detailed statistics`);
	console.log(`  export            - Export keep/remove decisions to CSV`);
	console.log(`  open <username>   - Show full profile details`);
	console.log(`  keep <username>   - Mark account to keep`);
	console.log(`  remove <username> - Mark account to remove`);
	console.log(`  reset <username>  - Reset account decision`);
	db.close();
	process.exit(0);
}

if (command === 'list') {
	const filter = args[1] || 'all';
	let query =
		'SELECT username, full_name, followers, bio, keep FROM profiles';

	if (filter === 'keep') query += ' WHERE keep = 1';
	else if (filter === 'remove') query += ' WHERE keep = 0';
	else if (filter === 'pending') query += ' WHERE keep IS NULL';

	query += ' ORDER BY followers DESC';

	const accounts = db.query(query).all();

	console.log(`📋 ${filter.toUpperCase()} accounts (${accounts.length}):\n`);
	accounts.forEach((acc, i) => {
		const status = acc.keep === 1 ? '✅' : acc.keep === 0 ? '❌' : '⏳';
		const bio = acc.bio ? acc.bio.substring(0, 35).replace(/\n/g, ' ') : '';
		console.log(
			`${status} @${acc.username.padEnd(22)} ${formatCount(
				acc.followers
			).padStart(7)} | ${bio}`
		);
	});
} else if (command === 'stats') {
	const byFollowers = db
		.query(
			`
		SELECT 
			CASE 
				WHEN followers >= 1000000 THEN '1M+'
				WHEN followers >= 100000 THEN '100K-1M'
				WHEN followers >= 10000 THEN '10K-100K'
				WHEN followers >= 1000 THEN '1K-10K'
				WHEN followers >= 100 THEN '100-1K'
				ELSE '0-100'
			END as range,
			COUNT(*) as count
		FROM profiles
		WHERE followers IS NOT NULL
		GROUP BY range
		ORDER BY MIN(followers) DESC
	`
		)
		.all();

	console.log(`📊 Distribution by followers:`);
	byFollowers.forEach((r) =>
		console.log(`  ${r.range.padEnd(10)} ${r.count} accounts`)
	);

	const verified = db
		.query(`SELECT COUNT(*) as c FROM profiles WHERE is_verified = 1`)
		.get();
	const private_ = db
		.query(`SELECT COUNT(*) as c FROM profiles WHERE is_private = 1`)
		.get();

	console.log(`\n🔷 Verified accounts: ${verified.c}`);
	console.log(`🔒 Private accounts: ${private_.c}`);
} else if (command === 'search') {
	const query = args.slice(1).join(' ');
	const accounts = db
		.query(
			`
		SELECT username, full_name, followers, bio, keep 
		FROM profiles 
		WHERE username LIKE ? OR bio LIKE ? OR full_name LIKE ?
		ORDER BY followers DESC
	`
		)
		.all(`%${query}%`, `%${query}%`, `%${query}%`);

	console.log(`🔍 Search results for "${query}" (${accounts.length}):\n`);
	accounts.forEach((acc) => {
		const status = acc.keep === 1 ? '✅' : acc.keep === 0 ? '❌' : '⏳';
		console.log(
			`${status} @${acc.username.padEnd(22)} ${formatCount(
				acc.followers
			).padStart(7)}`
		);
		if (acc.bio)
			console.log(`   ${acc.bio.substring(0, 70).replace(/\n/g, ' ')}`);
	});
} else if (command === 'open') {
	const username = args[1];
	const acc = db
		.query(`SELECT * FROM profiles WHERE username = ?`)
		.get(username);

	if (!acc) {
		console.log(`❌ Account @${username} not found`);
	} else {
		const status =
			acc.keep === 1
				? '✅ KEEP'
				: acc.keep === 0
				? '❌ REMOVE'
				: '⏳ PENDING';
		console.log(`\n👤 @${acc.username} ${acc.is_verified ? '✓' : ''}`);
		console.log(`   ${acc.full_name || ''}`);
		console.log(`   Status: ${status}`);
		console.log(`\n📊 Stats:`);
		console.log(`   Followers: ${formatCount(acc.followers)}`);
		console.log(`   Following: ${formatCount(acc.following)}`);
		console.log(`   Posts: ${acc.posts}`);
		console.log(`   Private: ${acc.is_private ? 'Yes' : 'No'}`);
		console.log(`\n📝 Bio:`);
		console.log(`   ${acc.bio || '(no bio)'}`);
		console.log(`\n🔗 https://instagram.com/${acc.username}`);
		console.log(`\n📅 Followed: ${acc.followed_at}`);
		if (acc.notes) console.log(`📌 Notes: ${acc.notes}`);
	}
} else if (command === 'keep' || command === 'remove' || command === 'reset') {
	const username = args[1];
	const value = command === 'keep' ? 1 : command === 'remove' ? 0 : null;

	db.run(`UPDATE profiles SET keep = ? WHERE username = ?`, [
		value,
		username,
	]);
	const emoji =
		command === 'keep' ? '✅' : command === 'remove' ? '❌' : '🔄';
	console.log(`${emoji} @${username} marked as ${command.toUpperCase()}`);
} else if (command === 'export') {
	const keepList = db
		.query(`SELECT username FROM profiles WHERE keep = 1`)
		.all();
	const removeList = db
		.query(`SELECT username FROM profiles WHERE keep = 0`)
		.all();

	await Bun.write(
		'keep_list.txt',
		keepList.map((a) => a.username).join('\n')
	);
	await Bun.write(
		'remove_list.txt',
		removeList.map((a) => a.username).join('\n')
	);

	console.log(`✅ Exported ${keepList.length} accounts to keep_list.txt`);
	console.log(`❌ Exported ${removeList.length} accounts to remove_list.txt`);
} else if (command === 'review') {
	const rl = readline.createInterface({
		input: process.stdin,
		output: process.stdout,
	});

	const pending = db
		.query(
			`
		SELECT * FROM profiles 
		WHERE keep IS NULL 
		ORDER BY followers DESC
	`
		)
		.all();

	console.log(`\n🔄 Starting review of ${pending.length} pending accounts`);
	console.log(
		`Commands: [y]es/keep, [n]o/remove, [s]kip, [o]pen in browser, [q]uit\n`
	);

	let i = 0;

	const showAccount = () => {
		if (i >= pending.length) {
			console.log('\n✅ Review complete!');
			rl.close();
			db.close();
			return;
		}

		const acc = pending[i];
		console.log(
			`\n[${i + 1}/${pending.length}] ━━━━━━━━━━━━━━━━━━━━━━━━━━`
		);
		console.log(
			`👤 @${acc.username} ${acc.is_verified ? '✓' : ''} ${
				acc.is_private ? '🔒' : ''
			}`
		);
		console.log(`   ${acc.full_name || ''}`);
		console.log(
			`📊 ${formatCount(acc.followers)} followers | ${formatCount(
				acc.following
			)} following | ${acc.posts} posts`
		);
		if (acc.bio) {
			console.log(
				`📝 ${acc.bio.substring(0, 100).replace(/\n/g, ' ')}${
					acc.bio.length > 100 ? '...' : ''
				}`
			);
		}

		rl.question('\n[y/n/s/o/q]: ', (answer) => {
			const cmd = answer.toLowerCase().trim();

			if (cmd === 'y' || cmd === 'yes' || cmd === 'keep') {
				db.run(`UPDATE profiles SET keep = 1 WHERE username = ?`, [
					acc.username,
				]);
				console.log('✅ Marked to KEEP');
				i++;
			} else if (cmd === 'n' || cmd === 'no' || cmd === 'remove') {
				db.run(`UPDATE profiles SET keep = 0 WHERE username = ?`, [
					acc.username,
				]);
				console.log('❌ Marked to REMOVE');
				i++;
			} else if (cmd === 's' || cmd === 'skip') {
				console.log('⏭️ Skipped');
				i++;
			} else if (cmd === 'o' || cmd === 'open') {
				console.log(`🔗 Opening https://instagram.com/${acc.username}`);
				Bun.spawn([
					'xdg-open',
					`https://instagram.com/${acc.username}`,
				]);
			} else if (cmd === 'q' || cmd === 'quit') {
				console.log('\n👋 Review paused. Run again to continue.');
				rl.close();
				db.close();
				return;
			}

			showAccount();
		});
	};

	showAccount();
} else {
	console.log(`❌ Unknown command: ${command}`);
}
