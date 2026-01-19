import { Database } from 'bun:sqlite';

const db = new Database('./following.db');

// Format follower count
function formatCount(num) {
	if (num === null || num === undefined) return '-';
	if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
	if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
	return num.toString();
}

// Get stats
function getStats() {
	return db
		.query(
			`
		SELECT
			COUNT(*) as total,
			COUNT(CASE WHEN keep = 1 THEN 1 END) as kept,
			COUNT(CASE WHEN keep = 0 THEN 1 END) as removed,
			COUNT(CASE WHEN keep IS NULL THEN 1 END) as pending,
			COUNT(CASE WHEN followers IS NOT NULL THEN 1 END) as fetched
		FROM profiles
	`
		)
		.get();
}

// HTML template - Admin Dashboard Table Style
function renderHTML(
	profiles,
	filter,
	page,
	totalPages,
	stats,
	search,
	perPage,
	sortBy,
	sortDir
) {
	// Helper to generate sort URL
	const sortUrl = (col) => {
		let newDir = 'desc';
		if (sortBy === col) {
			if (sortDir === 'desc') newDir = 'asc';
			else if (sortDir === 'asc') newDir = '';
			else newDir = 'desc';
		}
		return `/?filter=${filter}&search=${encodeURIComponent(
			search
		)}&perPage=${perPage}&sort=${newDir ? col : ''}&dir=${newDir}`;
	};

	// Helper for sort indicator
	const sortIcon = (col) => {
		if (sortBy !== col) return '<span class="sort-icon">⇅</span>';
		if (sortDir === 'desc')
			return '<span class="sort-icon active">↓</span>';
		if (sortDir === 'asc') return '<span class="sort-icon active">↑</span>';
		return '<span class="sort-icon">⇅</span>';
	};

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta name="referrer" content="no-referrer">
	<title>Instagram Following Manager</title>
	<style>
		* { box-sizing: border-box; margin: 0; padding: 0; }
		body {
			font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
			background: #0f0f0f;
			color: #e0e0e0;
			font-size: 14px;
		}
		.header {
			background: #1a1a1a;
			padding: 15px 20px;
			border-bottom: 1px solid #333;
			position: sticky;
			top: 0;
			z-index: 100;
		}
		.header-top {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: 12px;
		}
		.header h1 { font-size: 1.3rem; }
		.stats-bar {
			display: flex;
			gap: 20px;
			font-size: 0.85rem;
		}
		.stats-bar span { color: #888; }
		.stats-bar .num { font-weight: 600; color: #fff; margin-right: 3px; }
		.stats-bar .keep .num { color: #22c55e; }
		.stats-bar .remove .num { color: #ef4444; }
		.stats-bar .pending .num { color: #f59e0b; }
		.toolbar {
			display: flex;
			gap: 10px;
			align-items: center;
			flex-wrap: wrap;
		}
		.toolbar-group {
			display: flex;
			gap: 5px;
			align-items: center;
		}
		.btn {
			padding: 6px 12px;
			border-radius: 6px;
			border: 1px solid #444;
			background: #252525;
			color: #e0e0e0;
			cursor: pointer;
			font-size: 0.85rem;
			transition: all 0.15s;
		}
		.btn:hover { background: #333; border-color: #555; }
		.btn.active { background: #3b82f6; border-color: #3b82f6; }
		.btn-danger { background: #dc2626; border-color: #dc2626; }
		.btn-danger:hover { background: #b91c1c; }
		.btn-success { background: #16a34a; border-color: #16a34a; }
		.btn-success:hover { background: #15803d; }
		.search-box {
			padding: 6px 12px;
			border-radius: 6px;
			border: 1px solid #444;
			background: #1a1a1a;
			color: #e0e0e0;
			width: 200px;
		}
		.search-box:focus { outline: none; border-color: #3b82f6; }
		select {
			padding: 6px 10px;
			border-radius: 6px;
			border: 1px solid #444;
			background: #252525;
			color: #e0e0e0;
			cursor: pointer;
		}
		.container { padding: 0; }
		.mass-actions {
			background: #1f1f1f;
			padding: 10px 20px;
			border-bottom: 1px solid #333;
			display: flex;
			align-items: center;
			gap: 15px;
		}
		.selected-count { color: #888; font-size: 0.85rem; }
		.selected-count strong { color: #fff; }
		table {
			width: 100%;
			border-collapse: collapse;
		}
		th {
			background: #1a1a1a;
			padding: 10px 12px;
			text-align: left;
			font-weight: 500;
			color: #888;
			border-bottom: 1px solid #333;
			position: sticky;
			top: 100px;
			z-index: 50;
			user-select: none;
		}
		th.sortable { cursor: pointer; }
		th.sortable:hover { color: #fff; background: #252525; }
		th.sorted { color: #3b82f6; }
		.sort-icon { margin-left: 5px; font-size: 0.7rem; opacity: 0.5; }
		.sort-icon.active { opacity: 1; color: #3b82f6; }
		td {
			padding: 8px 12px;
			border-bottom: 1px solid #222;
			vertical-align: middle;
		}
		tr:hover { background: #1a1a1a; }
		tr.selected { background: #1e3a5f; }
		tr.to-remove { background: rgba(220, 38, 38, 0.1); }
		tr.to-keep { background: rgba(34, 197, 94, 0.05); }
		.checkbox { width: 40px; text-align: center; }
		.checkbox input { width: 16px; height: 16px; cursor: pointer; }
		.avatar-cell { width: 50px; text-align: center; position: relative; }
		.avatar-wrapper { position: relative; display: inline-block; cursor: pointer; }
		.avatar {
			width: 36px;
			height: 36px;
			border-radius: 50%;
			object-fit: cover;
			background: #333;
			transition: transform 0.15s;
		}
		.avatar-wrapper:hover .avatar { transform: scale(1.1); }
		.avatar-preview {
			display: none;
			position: absolute;
			left: 50px;
			top: 50%;
			transform: translateY(-50%);
			z-index: 1000;
			border-radius: 12px;
			box-shadow: 0 8px 32px rgba(0,0,0,0.5);
			border: 2px solid #333;
			background: #1a1a1a;
			padding: 4px;
		}
		.avatar-wrapper:hover .avatar-preview { display: block; }
		.avatar-preview img {
			width: 200px;
			height: 200px;
			border-radius: 8px;
			object-fit: cover;
		}
		.avatar-placeholder {
			width: 36px;
			height: 36px;
			border-radius: 50%;
			background: #333;
			display: flex;
			align-items: center;
			justify-content: center;
			color: #666;
			font-size: 16px;
		}
		.user-cell { min-width: 180px; }
		.username {
			font-weight: 500;
			color: #fff;
			text-decoration: none;
		}
		.username:hover { text-decoration: underline; color: #3b82f6; }
		.badges { font-size: 0.75rem; margin-left: 5px; }
		.badge-verified { color: #3b82f6; }
		.badge-private { color: #888; }
		.full-name { color: #666; font-size: 0.8rem; }
		.bio-cell {
			max-width: 300px;
			color: #888;
			font-size: 0.8rem;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.num-cell { text-align: right; font-variant-numeric: tabular-nums; }
		.status-cell { width: 100px; text-align: center; }
		.status {
			display: inline-block;
			padding: 3px 8px;
			border-radius: 4px;
			font-size: 0.75rem;
			font-weight: 500;
		}
		.status-keep { background: rgba(34, 197, 94, 0.2); color: #22c55e; }
		.status-remove { background: rgba(239, 68, 68, 0.2); color: #ef4444; }
		.status-pending { background: rgba(245, 158, 11, 0.2); color: #f59e0b; }
		.actions-cell { width: 120px; }
		.actions-cell .btn { padding: 4px 8px; font-size: 0.75rem; }
		.pagination {
			display: flex;
			justify-content: space-between;
			align-items: center;
			padding: 15px 20px;
			background: #1a1a1a;
			border-top: 1px solid #333;
		}
		.pagination-info { color: #888; font-size: 0.85rem; }
		.pagination-links { display: flex; gap: 5px; }
		.pagination-links a {
			padding: 6px 10px;
			background: #252525;
			color: #e0e0e0;
			text-decoration: none;
			border-radius: 4px;
			border: 1px solid #333;
		}
		.pagination-links a:hover { background: #333; }
		.pagination-links a.active { background: #3b82f6; border-color: #3b82f6; }
		.pagination-links a.disabled { opacity: 0.4; pointer-events: none; }
		.date-cell { color: #666; font-size: 0.8rem; white-space: nowrap; }
	</style>
</head>
<body>
	<div class="header">
		<div class="header-top">
			<h1>📋 Instagram Following Manager</h1>
			<div class="stats-bar">
				<span><span class="num">${stats.total}</span> total</span>
				<span class="keep"><span class="num">${stats.kept}</span> keep</span>
				<span class="remove"><span class="num">${stats.removed}</span> remove</span>
				<span class="pending"><span class="num">${stats.pending}</span> pending</span>
			</div>
		</div>
		<div class="toolbar">
			<div class="toolbar-group">
				<a href="/?filter=all&perPage=${perPage}" class="btn ${
		filter === 'all' ? 'active' : ''
	}">All</a>
				<a href="/?filter=pending&perPage=${perPage}" class="btn ${
		filter === 'pending' ? 'active' : ''
	}">Pending</a>
				<a href="/?filter=keep&perPage=${perPage}" class="btn ${
		filter === 'keep' ? 'active' : ''
	}">Keep</a>
				<a href="/?filter=remove&perPage=${perPage}" class="btn ${
		filter === 'remove' ? 'active' : ''
	}">Remove</a>
				<a href="/?filter=fetched&perPage=${perPage}" class="btn ${
		filter === 'fetched' ? 'active' : ''
	}">With Data</a>
			</div>
			<input type="text" class="search-box" placeholder="Search username, bio..." value="${search}"
				onkeypress="if(event.key==='Enter')window.location='/?filter=${filter}&search='+encodeURIComponent(this.value)+'&perPage=${perPage}'">
			<select onchange="window.location='/?filter=${filter}&search=${encodeURIComponent(
		search
	)}&perPage='+this.value">
				<option value="50" ${perPage === 50 ? 'selected' : ''}>50 / page</option>
				<option value="100" ${perPage === 100 ? 'selected' : ''}>100 / page</option>
				<option value="200" ${perPage === 200 ? 'selected' : ''}>200 / page</option>
			</select>
		</div>
	</div>
	<div class="mass-actions">
		<input type="checkbox" id="selectAll" onchange="toggleSelectAll(this.checked)">
		<label for="selectAll" style="color:#888; cursor:pointer;">Select All</label>
		<span class="selected-count"><strong id="selectedCount">0</strong> selected</span>
		<button class="btn btn-danger" onclick="massAction(0)">🗑️ Remove Selected</button>
		<button class="btn btn-success" onclick="massAction(1)">✓ Keep Selected</button>
		<button class="btn" onclick="massAction(null)">↺ Reset Selected</button>
	</div>
	<div class="container">
		<table>
			<thead>
				<tr>
					<th class="checkbox">
						<input type="checkbox" id="select-all" onchange="toggleSelectAll(this)" title="Select all">
					</th>
					<th class="avatar-cell"></th>
					<th class="user-cell sortable ${
						sortBy === 'username' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('username')}'">
						Username ${sortIcon('username')}
					</th>
					<th class="bio-cell sortable ${
						sortBy === 'bio' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('bio')}'">
						Bio ${sortIcon('bio')}
					</th>
					<th class="num-cell sortable ${
						sortBy === 'followers' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('followers')}'">
						Followers ${sortIcon('followers')}
					</th>
					<th class="num-cell sortable ${
						sortBy === 'following' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('following')}'">
						Following ${sortIcon('following')}
					</th>
					<th class="num-cell sortable ${
						sortBy === 'posts' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('posts')}'">
						Posts ${sortIcon('posts')}
					</th>
					<th class="date-cell sortable ${
						sortBy === 'followed_at' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('followed_at')}'">
						Followed ${sortIcon('followed_at')}
					</th>
					<th class="status-cell sortable ${
						sortBy === 'keep' ? 'sorted' : ''
					}" onclick="location.href='${sortUrl('keep')}'">
						Status ${sortIcon('keep')}
					</th>
					<th class="actions-cell">Actions</th>
				</tr>
			</thead>
			<tbody>
				${profiles
					.map(
						(p) => `
					<tr id="row-${p.username}" class="${
							p.keep === 0
								? 'to-remove'
								: p.keep === 1
								? 'to-keep'
								: ''
						}">
						<td class="checkbox">
							<input type="checkbox" class="row-select" data-username="${
								p.username
							}" onchange="updateSelection()">
						</td>
						<td class="avatar-cell">
							${(() => {
								const avatarSrc = p.local_avatar
									? `/avatars/${p.local_avatar}`
									: p.profile_pic_url;
								return avatarSrc
									? `<div class="avatar-wrapper">
										<img class="avatar" src="${avatarSrc}" alt="@${p.username}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 36 36%22><rect fill=%22%23333%22 width=%2236%22 height=%2236%22/><text x=%2218%22 y=%2224%22 text-anchor=%22middle%22 fill=%22%23666%22 font-size=%2216%22>?</text></svg>'">
										<div class="avatar-preview"><img src="${avatarSrc}" referrerpolicy="no-referrer" onerror="this.parentElement.style.display='none'"></div>
									</div>`
									: `<div class="avatar-placeholder">?</div>`;
							})()}
						</td>
						<td class="user-cell">
							<a class="username" href="https://instagram.com/${p.username}" target="_blank">
								@${p.username}
							</a>
							<span class="badges">
								${p.is_verified ? '<span class="badge-verified">✓</span>' : ''}
								${p.is_private ? '<span class="badge-private">🔒</span>' : ''}
							</span>
							<div class="full-name">${p.full_name || ''}</div>
						</td>
						<td class="bio-cell" title="${(p.bio || '')
							.replace(/"/g, '&quot;')
							.replace(/\n/g, ' ')}">${(p.bio || '').replace(
							/\n/g,
							' '
						)}</td>
						<td class="num-cell">${formatCount(p.followers)}</td>
						<td class="num-cell">${formatCount(p.following)}</td>
						<td class="num-cell">${p.posts ?? '-'}</td>
						<td class="date-cell">${
							p.followed_at
								? new Date(p.followed_at).toLocaleDateString()
								: '-'
						}</td>
						<td class="status-cell">
							<span class="status ${
								p.keep === 1
									? 'status-keep'
									: p.keep === 0
									? 'status-remove'
									: 'status-pending'
							}">
								${p.keep === 1 ? 'Keep' : p.keep === 0 ? 'Remove' : 'Pending'}
							</span>
						</td>
						<td class="actions-cell">
							<button class="btn btn-success" onclick="setStatus('${
								p.username
							}', 1)" title="Keep">✓</button>
							<button class="btn btn-danger" onclick="setStatus('${
								p.username
							}', 0)" title="Remove">✗</button>
						</td>
					</tr>
				`
					)
					.join('')}
			</tbody>
		</table>
		<div class="pagination">
			<div class="pagination-info">
				Showing ${(page - 1) * perPage + 1} - ${Math.min(
		page * perPage,
		stats.total
	)} of ${stats.total}
			</div>
			<div class="pagination-links">
				<a href="/?filter=${filter}&page=1&search=${encodeURIComponent(
		search
	)}&perPage=${perPage}&sort=${sortBy}&dir=${sortDir}" class="${
		page <= 1 ? 'disabled' : ''
	}">«</a>
				<a href="/?filter=${filter}&page=${page - 1}&search=${encodeURIComponent(
		search
	)}&perPage=${perPage}&sort=${sortBy}&dir=${sortDir}" class="${
		page <= 1 ? 'disabled' : ''
	}">‹</a>
				${Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
					let p;
					if (totalPages <= 7) p = i + 1;
					else if (page <= 4) p = i + 1;
					else if (page >= totalPages - 3) p = totalPages - 6 + i;
					else p = page - 3 + i;
					return `<a href="/?filter=${filter}&page=${p}&search=${encodeURIComponent(
						search
					)}&perPage=${perPage}&sort=${sortBy}&dir=${sortDir}" class="${
						p === page ? 'active' : ''
					}">${p}</a>`;
				}).join('')}
				<a href="/?filter=${filter}&page=${page + 1}&search=${encodeURIComponent(
		search
	)}&perPage=${perPage}&sort=${sortBy}&dir=${sortDir}" class="${
		page >= totalPages ? 'disabled' : ''
	}">›</a>
				<a href="/?filter=${filter}&page=${totalPages}&search=${encodeURIComponent(
		search
	)}&perPage=${perPage}&sort=${sortBy}&dir=${sortDir}" class="${
		page >= totalPages ? 'disabled' : ''
	}">»</a>
			</div>
		</div>
	</div>
	<script>
		function updateSelection() {
			const checkboxes = document.querySelectorAll('.row-select:checked');
			const allCheckboxes = document.querySelectorAll('.row-select');
			document.getElementById('selectedCount').textContent = checkboxes.length;
			document.getElementById('select-all').checked =
				checkboxes.length === allCheckboxes.length && allCheckboxes.length > 0;
		}

		function toggleSelectAll(el) {
			document.querySelectorAll('.row-select').forEach(cb => cb.checked = el.checked);
			updateSelection();
		}

		async function setStatus(username, status) {
			await fetch('/api/status', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ username, status })
			});
			const row = document.getElementById('row-' + username);
			row.classList.remove('to-remove', 'to-keep');
			if (status === 0) row.classList.add('to-remove');
			if (status === 1) row.classList.add('to-keep');
			const statusCell = row.querySelector('.status');
			statusCell.className = 'status ' + (status === 1 ? 'status-keep' : status === 0 ? 'status-remove' : 'status-pending');
			statusCell.textContent = status === 1 ? 'Keep' : status === 0 ? 'Remove' : 'Pending';
		}

		async function massAction(status) {
			const selected = Array.from(document.querySelectorAll('.row-select:checked'))
				.map(cb => cb.dataset.username);
			if (selected.length === 0) return alert('No profiles selected');
			if (!confirm(\`Set \${selected.length} profiles to \${status === 1 ? 'KEEP' : status === 0 ? 'REMOVE' : 'RESET'}?\`)) return;

			await fetch('/api/mass-status', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ usernames: selected, status })
			});
			location.reload();
		}
	</script>
</body>
</html>`;
}

const server = Bun.serve({
	port: 3000,
	async fetch(req) {
		const url = new URL(req.url);

		// Serve avatar images
		if (url.pathname.startsWith('/avatars/')) {
			const filename = url.pathname.replace('/avatars/', '');
			const file = Bun.file(`./avatars/${filename}`);
			if (await file.exists()) {
				return new Response(file, {
					headers: {
						'Content-Type': file.type || 'image/jpeg',
						'Cache-Control': 'max-age=86400',
					},
				});
			}
			return new Response('Not found', { status: 404 });
		}

		// API endpoint to update single status
		if (url.pathname === '/api/status' && req.method === 'POST') {
			const { username, status } = await req.json();
			db.run('UPDATE profiles SET keep = ? WHERE username = ?', [
				status,
				username,
			]);
			return new Response(JSON.stringify({ ok: true }), {
				headers: { 'Content-Type': 'application/json' },
			});
		}

		// API endpoint for mass status update
		if (url.pathname === '/api/mass-status' && req.method === 'POST') {
			const { usernames, status } = await req.json();
			const stmt = db.prepare(
				'UPDATE profiles SET keep = ? WHERE username = ?'
			);
			for (const username of usernames) {
				stmt.run(status, username);
			}
			return new Response(
				JSON.stringify({ ok: true, count: usernames.length }),
				{
					headers: { 'Content-Type': 'application/json' },
				}
			);
		}

		// Main page
		if (url.pathname === '/') {
			const filter = url.searchParams.get('filter') || 'all';
			const search = url.searchParams.get('search') || '';
			const page = parseInt(url.searchParams.get('page') || '1');
			const perPage = parseInt(url.searchParams.get('perPage') || '50');
			const sortBy = url.searchParams.get('sort') || '';
			const sortDir = url.searchParams.get('dir') || '';

			let whereClause = '';
			if (filter === 'keep') whereClause = 'WHERE keep = 1';
			else if (filter === 'remove') whereClause = 'WHERE keep = 0';
			else if (filter === 'pending') whereClause = 'WHERE keep IS NULL';
			else if (filter === 'fetched')
				whereClause = 'WHERE followers IS NOT NULL';

			if (search) {
				const searchEscaped = search.replace(/'/g, "''");
				const searchCondition = `(username LIKE '%${searchEscaped}%' OR bio LIKE '%${searchEscaped}%' OR full_name LIKE '%${searchEscaped}%')`;
				whereClause = whereClause
					? `${whereClause} AND ${searchCondition}`
					: `WHERE ${searchCondition}`;
			}

			// Build ORDER BY clause
			const validSortColumns = [
				'username',
				'bio',
				'followers',
				'following',
				'posts',
				'followed_at',
				'keep',
			];
			let orderClause = '';
			if (
				sortBy &&
				validSortColumns.includes(sortBy) &&
				(sortDir === 'asc' || sortDir === 'desc')
			) {
				const nullsLast =
					sortDir === 'desc'
						? 'CASE WHEN ' + sortBy + ' IS NULL THEN 1 ELSE 0 END, '
						: 'CASE WHEN ' +
						  sortBy +
						  ' IS NULL THEN 0 ELSE 1 END, ';
				orderClause = `ORDER BY ${nullsLast}${sortBy} ${sortDir.toUpperCase()}`;
			} else {
				orderClause =
					'ORDER BY CASE WHEN followers IS NULL THEN 1 ELSE 0 END, followers DESC';
			}

			const countResult = db
				.query(`SELECT COUNT(*) as count FROM profiles ${whereClause}`)
				.get();
			const totalPages = Math.ceil(countResult.count / perPage);

			const profiles = db
				.query(
					`
				SELECT * FROM profiles
				${whereClause}
				${orderClause}
				LIMIT ${perPage} OFFSET ${(page - 1) * perPage}
			`
				)
				.all();

			const stats = getStats();

			return new Response(
				renderHTML(
					profiles,
					filter,
					page,
					totalPages,
					stats,
					search,
					perPage,
					sortBy,
					sortDir
				),
				{ headers: { 'Content-Type': 'text/html' } }
			);
		}

		return new Response('Not Found', { status: 404 });
	},
});

console.log(`\n🌐 Server running at http://localhost:${server.port}`);
console.log(`   Open in your browser to review profiles\n`);
