
import {
  Fragment,
  useCallback,
  useEffect,
  useState
} from 'react';

import {
  LayoutDashboard,
  Users,
  ClipboardList,
  CreditCard,
  Tags,
  LogOut,
  RefreshCw,
  ScrollText,
  Search,
  Download,
  Check,
  X,
  Menu,
  MessageSquare,
  Mail,
  Trash2,
  Eye,
  EyeOff,
  ArrowLeft
} from 'lucide-react';

import * as XLSX from 'xlsx';

const API =
  import.meta.env.VITE_API_URL ||
  'http://localhost:5000/api';

async function request(path, { token, ...opts } = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      ...(opts.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(token
        ? { Authorization: `Bearer ${token}` }
        : {}),
      ...opts.headers
    }
  });

  const type = res.headers.get('content-type') || '';

  const data = type.includes('application/json')
    ? await res.json()
    : await res.text();

  if (!res.ok) {
    throw Error(data?.message || 'Request failed');
  }

  return data;
}

function exportRows(rows, name, excel = false) {
  if (!rows.length) {
    alert('No records to export.');
    return;
  }

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, 'RAIC');

  XLSX.writeFile(
    wb,
    `${name}.${excel ? 'xlsx' : 'csv'}`,
    excel ? { bookType: 'xlsx' } : { bookType: 'csv' }
  );
}

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}

function date(v) {
  return v ? new Date(v).toLocaleString('en-IN') : '—';
}

// Safely convert API values to text before rendering them in React.
// Some API responses contain populated registration objects instead of strings.
function displayValue(value, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'object') {
    if (value.registrationId !== undefined && value.registrationId !== value) {
      return displayValue(value.registrationId, fallback);
    }
    for (const key of ['name', 'teamName', 'title', 'label', 'email']) {
      if (value[key] !== undefined && value[key] !== value) {
        return displayValue(value[key], fallback);
      }
    }
  }
  return fallback;
}

export default function App() {
  const [token, setToken] = useState(
    localStorage.getItem('raicAdminToken') || ''
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [page, setPage] = useState('dashboard');
  const [data, setData] = useState({});
  const [tiers, setTiers] = useState([]);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [collegeFilter, setCollegeFilter] = useState('all');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobile, setMobile] = useState(false);

  // NEW: Tracks the expanded registration row.
  const [expandedTeam, setExpandedTeam] = useState(null);

  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedEnquiry, setSelectedEnquiry] = useState(null);

  // =====================================
  // LOAD PAGE DATA
  // =====================================

  const load = useCallback(async () => {
    if (!token) return;

    setBusy(true);
    setError('');

    try {
      if (page === 'dashboard') {
        setData(await request('/admin/dashboard', { token }));
      }

      if (page === 'registrations' || page === 'payments') {
        const q = new URLSearchParams({
          search,
          status,
          tier: tierFilter,
          ...(page === 'registrations' ? { college: collegeFilter } : {})
        });

        setData(
          await request(`/admin/${page}?${q}`, { token })
        );
      }

      if (page === 'participants') {
        setData(
          await request(
            `/admin/participants?search=${encodeURIComponent(search)}`,
            { token }
          )
        );
      }

      if (page === 'logs') {
        setData(
          await request(
            `/admin/logs?search=${encodeURIComponent(search)}`,
            { token }
          )
        );
      }

      if (page === 'tiers') {
        const d = await request('/tiers/admin/all', { token });
        setTiers(d.tiers || []);
      }

      if (page === 'enquiries') {
        const q = new URLSearchParams({
          search,
          status
        });

        setData(
          await request(`/admin/enquiries?${q}`, { token })
        );
      }

      // Keep sidebar unread count updated.
      const count = await request(
        '/admin/enquiries/unread-count',
        { token }
      );

      setUnreadCount(count.unread || 0);

    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [token, page, search, status, tierFilter, collegeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  // =====================================
  // LOGIN / LOGOUT
  // =====================================

  const login = async event => {
    event.preventDefault();

    setError('');
    setBusy(true);

    try {
      const d = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });

      if (d.user.role !== 'admin') {
        throw Error(
          'This account does not have administrator access.'
        );
      }

      localStorage.setItem('raicAdminToken', d.token);
      setToken(d.token);

    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('raicAdminToken');

    setToken('');
    setPassword('');
    setPage('dashboard');
  };

  // =====================================
  // PAYMENT REVIEW
  // =====================================

  const review = async (id, next) => {
    let remarks = '';

    if (next === 'rejected') {
      remarks =
        window.prompt(
          'Enter the reason for rejection (required):'
        ) || '';

      if (!remarks.trim()) return;
    }

    if (
      !window.confirm(
        `Are you sure you want to ${next} this payment?`
      )
    ) {
      return;
    }

    try {
      await request(`/admin/payments/${id}/review`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({ status: next, remarks })
      });

      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  // =====================================
  // TIER MANAGEMENT
  // =====================================

  const saveTier = async tier => {
    try {
      await request(`/tiers/admin/${tier._id}`, {
        token,
        method: 'PATCH',
        body: JSON.stringify({
          price: Number(tier.price),
          description: tier.description,
          isActive: tier.isActive
        })
      });

      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  // =====================================
  // PAYMENT PROOF
  // =====================================

  const viewProof = async id => {
    try {
      const res = await fetch(
        `${API}/admin/payments/${id}/proof`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw Error(d.message || 'Unable to open proof');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      window.open(url, '_blank', 'noopener');

      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      setError(e.message);
    }
  };

  // =====================================
  // RECEIPT DOWNLOAD
  // =====================================

  const receipt = async id => {
    try {
      const res = await fetch(
        `${API}/payments/${id}/receipt`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw Error(d.message || 'Unable to download receipt');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = `RAIC-Receipt-${id}.pdf`;
      a.click();

      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message);
    }
  };

  // =====================================
  // CONTACT ENQUIRY ACTIONS
  // =====================================

  const markEnquiry = async (id, nextStatus) => {
    try {
      await request(
        `/admin/enquiries/${id}/${nextStatus}`,
        {
          token,
          method: 'PATCH'
        }
      );

      setSelectedEnquiry(null);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  const deleteEnquiry = async id => {
    if (
      !window.confirm(
        'Are you sure you want to permanently delete this enquiry?'
      )
    ) {
      return;
    }

    try {
      await request(`/admin/enquiries/${id}`, {
        token,
        method: 'DELETE'
      });

      setSelectedEnquiry(null);
      await load();
    } catch (e) {
      setError(e.message);
    }
  };

  // =====================================
  // NAVIGATION
  // =====================================

  const nav = [
    ['dashboard', 'Overview', LayoutDashboard],
    ['registrations', 'Registrations', ClipboardList],
    ['payments', 'Payments', CreditCard],
    ['enquiries', 'Enquiries', MessageSquare],
    ['tiers', 'Tier Management', Tags],
    ['participants', 'Participants', Users],
    ['logs', 'Activity Logs', ScrollText]
  ];

  // =====================================
  // LOGIN PAGE
  // =====================================

  if (!token) {
    return (
      <main className="login">
        <form onSubmit={login}>
          <div className="mark">RAIC</div>

          <h1>Administrator Login</h1>

          <p>
            Sign in to manage hackathon registrations
            and payments.
          </p>

          {error && <div className="error">{error}</div>}

          <label>
            Email address

            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>

          <label>
            Password

            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>

          <button disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </main>
    );
  }

  // =====================================
  // ADMIN APPLICATION
  // =====================================

  return (
    <div className="shell">
      <style>{`
        .overview-stat, .registration-summary-card { position: relative; overflow: hidden; }
        .overview-stat::before, .registration-summary-card::before { content: ""; position: absolute; top: 0; left: 14px; width: 34px; height: 2px; background: #ff6b35; border-radius: 0 0 4px 4px; }
        .overview-stat { min-height: 142px; padding: 27px 26px; border: 1px solid rgba(255,255,255,.09); border-radius: 17px; background: linear-gradient(145deg,#171720,#111118); box-shadow: 0 8px 24px rgba(0,0,0,.16); transition: transform .2s ease,border-color .2s ease; }
        .overview-stat:hover, .registration-summary-card:hover { transform: translateY(-2px); border-color: rgba(255,107,53,.38); }
        .overview-stat span, .registration-summary-card span { display:block; color:#a6a6b2; font-size:14px; margin-bottom:25px; }
        .overview-stat strong { display:block; color:#f8f8fb; font-size: clamp(25px,2.2vw,35px); font-weight:800; letter-spacing:-.7px; line-height:1.1; }
        .overview-stat-2 strong { font-size: clamp(23px,2vw,34px); }
        .registration-summary { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:18px; margin: 4px 0 22px; }
        .registration-summary-card { min-width:0; min-height:142px; padding:25px 26px 21px; border:1px solid rgba(255,255,255,.09); border-radius:17px; background:linear-gradient(145deg,#171720,#111118); box-shadow:0 8px 24px rgba(0,0,0,.16); transition:transform .2s ease,border-color .2s ease; }
        .registration-summary-card strong { display:block; color:#f8f8fb; font-size:clamp(25px,2.1vw,34px); font-weight:800; line-height:1.12; letter-spacing:-.6px; overflow-wrap:anywhere; }
        .registration-summary-card small { display:block; margin-top:10px; color:#777784; font-size:11px; }
        .college-card strong { font-size:clamp(19px,1.8vw,27px); }
        .filters { align-items:center; gap:12px; flex-wrap:wrap; }
        .filters select, .filters .search { min-height:44px; border:1px solid rgba(255,255,255,.11); border-radius:11px; background:#15151e; color:#e9e9ef; }
        .filters select { padding:0 38px 0 14px; min-width:145px; }
        .filters select:focus, .filters input:focus { outline:none; border-color:#ff6b35; box-shadow:0 0 0 3px rgba(255,107,53,.12); }
        .filters .college-filter { min-width:220px; max-width:320px; }
        .registrations-table-wrap { border:1px solid rgba(255,255,255,.09); border-radius:16px; background:#111118; overflow:auto; box-shadow:0 12px 30px rgba(0,0,0,.18); }
        .registrations-table-wrap table { width:100%; min-width:980px; border-collapse:separate; border-spacing:0; }
        .registrations-table-wrap thead { position:sticky; top:0; z-index:2; }
        .registrations-table-wrap th { padding:17px 19px; color:#aeb0bd; background:#191923; border-bottom:1px solid rgba(255,255,255,.1); font-size:11px; font-weight:800; letter-spacing:.8px; text-transform:uppercase; white-space:nowrap; }
        .registrations-table-wrap td { padding:17px 19px; color:#e7e7ed; border-bottom:1px solid rgba(255,255,255,.065); vertical-align:middle; font-size:13px; }
        .registrations-table-wrap tbody tr:not(.team-members-expanded):hover { background:rgba(255,255,255,.025); }
        .registrations-table-wrap td small { display:block; margin-top:5px; color:#858592; font-size:11px; line-height:1.45; }
        .registrations-table-wrap tbody tr:last-child td { border-bottom:0; }
        .team-members-toggle { display:inline-flex; align-items:center; gap:8px; padding:9px 12px; border:1px solid rgba(169,138,203,.3); border-radius:10px; background:rgba(128,84,165,.13); color:#c8a9e8; font-weight:700; white-space:nowrap; cursor:pointer; }
        .team-members-toggle:hover { background:rgba(128,84,165,.23); }
        .team-members-toggle span { font-size:18px; line-height:12px; }
        .team-members-expanded td { padding:0!important; background:#0e0e15; }
        .team-members-container { padding:22px; border-top:1px solid rgba(255,107,53,.2); border-bottom:1px solid rgba(255,255,255,.06); }
        .team-members-title { display:flex; align-items:center; justify-content:space-between; gap:16px; margin-bottom:18px; }
        .team-members-title h3 { margin:0; color:#f5f5f8; font-size:15px; }
        .team-members-title p { margin:5px 0 0; color:#858592; font-size:12px; }
        .team-members-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:12px; }
        .team-member-card { display:flex; gap:13px; align-items:flex-start; padding:15px; border:1px solid rgba(255,255,255,.08); border-radius:12px; background:#171720; }
        .team-member-number { display:grid; place-items:center; flex:0 0 34px; width:34px; height:34px; border-radius:9px; background:rgba(255,107,53,.12); color:#ff8a60; font-size:12px; font-weight:800; }
        .team-member-info { min-width:0; display:grid; gap:6px; color:#a5a5b1; font-size:11px; overflow-wrap:anywhere; }
        .team-member-name { display:flex; flex-wrap:wrap; align-items:center; gap:8px; color:#f2f2f6; font-size:13px; }
        .team-leader-label, .team-tier-label { padding:5px 8px; border-radius:7px; background:rgba(255,107,53,.12); color:#ff916c; font-size:9px; font-weight:800; letter-spacing:.5px; }
        .team-members-empty { color:#9999a5; font-size:12px; }
        @media (max-width:900px) { .registration-summary { grid-template-columns:repeat(2,minmax(0,1fr)); } }
        @media (max-width:600px) { .registration-summary { grid-template-columns:1fr; gap:11px; } .registration-summary-card { min-height:116px; padding:20px; } .registration-summary-card span { margin-bottom:17px; } .overview-stat { min-height:118px; padding:21px; } .overview-stat span { margin-bottom:18px; } .filters .college-filter { width:100%; max-width:none; } .team-members-container { padding:15px; } .team-members-grid { grid-template-columns:1fr; } }
      `}</style>

      <aside className={mobile ? 'open' : ''}>

        <div className="brand">
          RAIC
          <small>ADMINISTRATION</small>
        </div>

        <div className="sidebar-label">
          MAIN MENU
        </div>

        {nav.map(([id, label, Icon]) => (
          <button
            key={id}
            className={page === id ? 'active' : ''}
            onClick={() => {
              setPage(id);
              setSearch('');
              setStatus('all');
              setTierFilter('all');
              setCollegeFilter('all');
              setSelectedEnquiry(null);
              setExpandedTeam(null);
              setMobile(false);
            }}
          >
            <Icon size={18} />

            <span>{label}</span>

            {id === 'enquiries' && unreadCount > 0 && (
              <span className="nav-count">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        ))}

        <button className="logout" onClick={logout}>
          <LogOut size={18} />
          Sign out
        </button>

      </aside>

      <main className="content">

        <header>
          <button
            className="mobile-menu"
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>

          <div>
            <span>RAIC HACKATHON MANAGEMENT</span>
            <h1>
              {nav.find(x => x[0] === page)?.[1]}
            </h1>
          </div>

          <button className="refresh" onClick={load}>
            <RefreshCw size={16} />
            Refresh
          </button>
        </header>

        {error && (
          <div className="error">{error}</div>
        )}

        {busy && (
          <p className="hint">Loading data…</p>
        )}

        {/* DASHBOARD */}

        {page === 'dashboard' && (
          <>
            <div className="stats">
              {[
                ['All registrations', data.stats?.totalRegistrations],
                ['Verified collection', money(data.stats?.verifiedCollections)],
                ['Active registrations', data.stats?.activeRegistrations],
                ['Cancelled registrations', data.stats?.cancelledRegistrations],
                ['Pending payments', data.stats?.pendingPayments],
                ['Approved payments', data.stats?.approvedPayments],
                ['Rejected payments', data.stats?.rejectedPayments],
                ['Website visitors', data.stats?.participants]
              ].map(([label, value], index) => (
                <article className={`overview-stat overview-stat-${index + 1}`} key={label}>
                  <span>{label}</span>
                  <strong>{value ?? '—'}</strong>
                </article>
              ))}
            </div>

            <section className="panel">
              <h2>Tier-wise active registrations</h2>

              <div className="tier-counts">
                {(data.tierCounts || []).map(x => (
                  <div key={x._id}>
                    <b>{x._id}</b>
                    <strong>{x.count}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>Recent registrations</h2>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Registration ID</th>
                      <th>Team</th>
                      <th>Participant</th>
                      <th>Tier</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(data.recentRegistrations || []).map(r => (
                      <tr key={r._id}>
                        <td>{r.registrationId}</td>
                        <td>{r.teamName}</td>
                        <td>
                          {r.userId?.name}
                          <small>{r.userId?.email}</small>
                        </td>
                        <td>{r.tier}</td>
                        <td>{date(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* REGISTRATIONS / PAYMENTS / PARTICIPANTS / LOGS */}

        {[
          'registrations',
          'payments',
          'participants',
          'logs'
        ].includes(page) && (
          <>
            <div className="filters">

              <div className="search">
                <Search size={17} />

                <input
                  placeholder="Search records…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              {(page === 'registrations' || page === 'payments') && (
                <>
                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value)}
                  >
                    <option value="all">All statuses</option>

                    {(page === 'payments'
                      ? ['pending', 'approved', 'rejected']
                      : ['active', 'cancelled']
                    ).map(x => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>

                  <select
                    value={tierFilter}
                    onChange={e => setTierFilter(e.target.value)}
                  >
                    <option value="all">All tiers</option>
                    {['Basic', 'Advanced', 'Hard'].map(x => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  {page === 'registrations' && (
                    <select
                      className="college-filter"
                      value={collegeFilter}
                      onChange={e => setCollegeFilter(e.target.value)}
                      aria-label="Filter registrations by college"
                    >
                      <option value="all">All colleges</option>
                      {(data.collegeOptions || []).map(college => (
                        <option key={college} value={college}>{college}</option>
                      ))}
                    </select>
                  )}
                </>
              )}

              {(page === 'registrations' || page === 'payments') && (
                <button
                  className="export"
                  onClick={() => {
                    const rows = (data.items || []).map(x =>
                      page === 'registrations'
                        ? (() => {
                            // Some API responses wrap the registration inside registrationId.
                            // Normalize both response shapes before exporting.
                            const registration =
                              x.registrationId &&
                              typeof x.registrationId === 'object' &&
                              !Array.isArray(x.registrationId)
                                ? x.registrationId
                                : x;

                            return {
                              'Registration ID':
                                typeof registration.registrationId === 'object'
                                  ? registration.registrationId?.registrationId || ''
                                  : registration.registrationId || '',
                              Team: registration.teamName || '',
                              College: registration.collegeName || '',
                              Participant: registration.userId?.name || '',
                              Email: registration.userId?.email || '',
                              'Team Members': (Array.isArray(registration.members)
                                ? registration.members
                                : []
                              )
                                .map((member, index) =>
                                  `${index + 1}. ${member.name || ''} | ${member.email || ''} | ${member.phone || ''}`
                                )
                                .join(' ; '),
                              Tier:
                                typeof registration.tier === 'object'
                                  ? registration.tier?.name || ''
                                  : registration.tier || '',
                              Amount: registration.amount ?? '',
                              Status: registration.status || '',
                              'Payment Status':
                                registration.latestPayment?.status || 'not_submitted',
                              Created: date(registration.createdAt)
                            };
                          })()
                        : {
                            'Transaction ID': x.transactionId,
                            'Registration ID':
                              x.registrationId?.registrationId,
                            Team: x.registrationId?.teamName,
                            Participant: x.userId?.name,
                            Amount: x.amount,
                            Status: x.status,
                            Remarks: x.remarks,
                            Created: date(x.createdAt)
                          }
                    );

                    exportRows(rows, `raic-${page}`);
                  }}
                >
                  <Download size={15} />
                  Export CSV
                </button>
              )}
            </div>

            {page === 'registrations' && (
              <section className="registration-summary" aria-label="Registration summary">
                <article className="registration-summary-card participants-card">
                  <span>Individual participants</span>
                  <strong>{Number(data.participantTotal ?? 0).toLocaleString('en-IN')}</strong>
                  <small>Total members across matching teams</small>
                </article>
                <article className="registration-summary-card teams-card">
                  <span>Teams matching filters</span>
                  <strong>{Number(data.total ?? (data.items || []).length).toLocaleString('en-IN')}</strong>
                  <small>Based on current search and filters</small>
                </article>
                <article className="registration-summary-card college-card">
                  <span>Selected college</span>
                  <strong>{collegeFilter === 'all' ? 'All colleges' : collegeFilter}</strong>
                  <small>College-wise registration view</small>
                </article>
              </section>
            )}

            <div className="table-wrap registrations-table-wrap">

              {page === 'registrations' && (
                <table>
                  <thead>
                    <tr>
                      <th>Registration</th>
                      <th>Team / College</th>
                      <th>Participant</th>
                      <th>Team Members</th>
                      <th>Tier</th>
                      <th>Fee</th>
                      <th>Registration</th>
                      <th>Payment</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(data.items || []).map(x => {
                      // The API can return either a registration directly or
                      // a wrapper whose registrationId contains the registration.
                      const registration =
                        x.registrationId &&
                        typeof x.registrationId === 'object' &&
                        !Array.isArray(x.registrationId)
                          ? x.registrationId
                          : x;

                      const members = Array.isArray(registration.members)
                        ? registration.members
                        : [];

                      const rowId = registration._id || x._id;
                      const isExpanded = expandedTeam === rowId;
                      const leaderEmail = registration.userId?.email?.toLowerCase();

                      return (
                        <Fragment key={rowId}>
                          <tr>
                            <td>
                              {displayValue(registration.registrationId)}
                              <small>{date(registration.createdAt)}</small>
                            </td>

                            <td>
                              {displayValue(registration.teamName)}
                              <small>{displayValue(registration.collegeName)}</small>
                            </td>

                            <td>
                              {displayValue(registration.userId?.name)}
                              <small>{displayValue(registration.userId?.email)}</small>
                            </td>

                            <td>
                              <button
                                type="button"
                                className="team-members-toggle"
                                onClick={() =>
                                  setExpandedTeam(
                                    isExpanded ? null : rowId
                                  )
                                }
                                aria-expanded={isExpanded}
                              >
                                <Users size={15} />
                                {members.length} Members
                                <span>{isExpanded ? '−' : '+'}</span>
                              </button>
                            </td>

                            <td>{displayValue(registration.tier?.name ?? registration.tier)}</td>

                            <td>{money(registration.amount)}</td>

                            <td>
                              <span className={`pill ${displayValue(registration.status, 'neutral')}`}>
                                {displayValue(registration.status)}
                              </span>
                            </td>

                            <td>
                              <span className={`pill ${displayValue(registration.latestPayment?.status, 'neutral')}`}>
                                {displayValue(registration.latestPayment?.status, 'not submitted')}
                              </span>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="team-members-expanded">
                              <td colSpan={8}>
                                <div className="team-members-container">

                                  <div className="team-members-title">
                                    <div>
                                      <h3>
                                        {displayValue(registration.teamName, 'Team')} — Team Members
                                      </h3>
                                      <p>
                                        {members.length} registered members
                                      </p>
                                    </div>

                                    <span className="team-tier-label">
                                      {displayValue(registration.tier?.name ?? registration.tier)}
                                    </span>
                                  </div>

                                  {members.length > 0 ? (
                                    <div className="team-members-grid">
                                      {members.map((member, index) => {
                                        const isLeader =
                                          member.email?.toLowerCase() ===
                                          leaderEmail;

                                        return (
                                          <div
                                            className="team-member-card"
                                            key={`${rowId}-${index}`}
                                          >
                                            <div className="team-member-number">
                                              {String(index + 1).padStart(2, '0')}
                                            </div>

                                            <div className="team-member-info">
                                              <div className="team-member-name">
                                                <strong>
                                                  {displayValue(member.name, 'Name unavailable')}
                                                </strong>

                                                {isLeader && (
                                                  <span className="team-leader-label">
                                                    TEAM LEADER
                                                  </span>
                                                )}
                                              </div>

                                              <span>
                                                {displayValue(member.email, 'Email unavailable')}
                                              </span>

                                              <span>
                                                {displayValue(member.phone, 'Phone unavailable')}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <p className="team-members-empty">
                                      No member information is included in this registration response.
                                    </p>
                                  )}

                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}

                    {(data.items || []).length === 0 && (
                      <tr>
                        <td colSpan={8} className="empty-state">
                          No registrations found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}

              {page === 'payments' && (
                <table>
                  <thead>
                    <tr>
                      <th>Registration / Team</th>
                      <th>Participant</th>
                      <th>UTR / Transaction</th>
                      <th>Amount</th>
                      <th>Proof</th>
                      <th>Status / Remarks</th>
                      <th>Decision</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(data.items || []).map(p => (
                      <tr key={p._id}>
                        <td>
                          {p.registrationId?.registrationId}
                          <small>{p.registrationId?.teamName}</small>
                        </td>

                        <td>
                          {p.userId?.name}
                          <small>{p.userId?.email}</small>
                        </td>

                        <td>
                          {p.transactionId}
                          <small>{date(p.createdAt)}</small>
                        </td>

                        <td>{money(p.amount)}</td>

                        <td>
                          <button className="link-button" onClick={() => viewProof(p._id)}>
                            View proof
                          </button>

                          {p.status === 'approved' && (
                            <button className="link-button" onClick={() => receipt(p._id)}>
                              Receipt PDF
                            </button>
                          )}
                        </td>

                        <td>
                          <span className={`pill ${p.status}`}>
                            {p.status}
                          </span>
                          {p.remarks && <small>{p.remarks}</small>}
                        </td>

                        <td>
                          {p.status === 'pending' ? (
                            <>
                              <button className="yes" onClick={() => review(p._id, 'approved')}>
                                <Check size={14} /> Approve
                              </button>

                              <button className="no" onClick={() => review(p._id, 'rejected')}>
                                <X size={14} /> Reject
                              </button>
                            </>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {page === 'participants' && (
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Joined</th>
                      <th>Account</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(data.items || []).map(u => (
                      <tr key={u._id}>
                        <td>{u.name}</td>
                        <td>{u.email}</td>
                        <td>{u.phone}</td>
                        <td>{date(u.createdAt)}</td>
                        <td>{u.isActive ? 'Active' : 'Inactive'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {page === 'logs' && (
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Administrator</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>Details</th>
                      <th>IP</th>
                    </tr>
                  </thead>

                  <tbody>
                    {(data.items || []).map(l => (
                      <tr key={l._id}>
                        <td>{date(l.createdAt)}</td>
                        <td>{l.adminEmail}</td>
                        <td>{l.action}</td>
                        <td>
                          {l.entityType}
                          <small>{l.entityId}</small>
                        </td>
                        <td>{l.details}</td>
                        <td>{l.ip}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

            </div>

            <p className="hint">
              {data.total ?? data.items?.length ?? 0} records.
              Search and filters are applied when you load the results.
            </p>
          </>
        )}

        {/* CONTACT ENQUIRIES */}

        {page === 'enquiries' && (
          <>
            {selectedEnquiry ? (
              <section className="panel enquiry-detail">

                <button
                  className="back-button"
                  onClick={() => setSelectedEnquiry(null)}
                >
                  <ArrowLeft size={16} />
                  Back to enquiries
                </button>

                <div className="enquiry-detail-heading">
                  <div>
                    <span className={`pill ${selectedEnquiry.status}`}>
                      {selectedEnquiry.status}
                    </span>

                    <h2>{selectedEnquiry.subject}</h2>
                    <p>{date(selectedEnquiry.createdAt)}</p>
                  </div>
                </div>

                <div className="enquiry-sender">
                  <div className="enquiry-avatar">
                    {selectedEnquiry.name?.charAt(0)?.toUpperCase()}
                  </div>

                  <div>
                    <strong>{selectedEnquiry.name}</strong>
                    <a href={`mailto:${selectedEnquiry.email}`}>
                      {selectedEnquiry.email}
                    </a>
                  </div>
                </div>

                <div className="enquiry-message">
                  <h3>Message</h3>
                  <p>{selectedEnquiry.message}</p>
                </div>

                <div className="enquiry-actions">
                  {selectedEnquiry.status === 'unread' ? (
                    <button
                      className="yes"
                      onClick={() => markEnquiry(selectedEnquiry._id, 'read')}
                    >
                      <Check size={15} />
                      Mark as read
                    </button>
                  ) : (
                    <button
                      className="export"
                      onClick={() => markEnquiry(selectedEnquiry._id, 'unread')}
                    >
                      <Mail size={15} />
                      Mark as unread
                    </button>
                  )}

                  <a
                    className="export"
                    href={`mailto:${selectedEnquiry.email}?subject=${encodeURIComponent(`Re: ${selectedEnquiry.subject}`)}`}
                  >
                    <Mail size={15} />
                    Reply by email
                  </a>

                  <button
                    className="no"
                    onClick={() => deleteEnquiry(selectedEnquiry._id)}
                  >
                    <Trash2 size={15} />
                    Delete enquiry
                  </button>
                </div>

              </section>
            ) : (
              <>
                <div className="enquiry-summary">
                  <div>
                    <span>Total enquiries</span>
                    <strong>{data.total ?? 0}</strong>
                  </div>

                  <div>
                    <span>Unread enquiries</span>
                    <strong>{data.unread ?? unreadCount}</strong>
                  </div>
                </div>

                <div className="filters">
                  <div className="search">
                    <Search size={17} />

                    <input
                      placeholder="Search name, email, subject or message…"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                    />
                  </div>

                  <select
                    value={status}
                    onChange={e => setStatus(e.target.value)}
                  >
                    <option value="all">All enquiries</option>
                    <option value="unread">Unread</option>
                    <option value="read">Read</option>
                  </select>
                </div>

                <div className="table-wrap">
                  <table className="enquiry-table">
                    <thead>
                      <tr>
                        <th>Status</th>
                        <th>Sender</th>
                        <th>Subject</th>
                        <th>Received</th>
                        <th>Actions</th>
                      </tr>
                    </thead>

                    <tbody>
                      {(data.items || []).map(item => (
                        <tr
                          key={item._id}
                          className={item.status === 'unread' ? 'unread-row' : ''}
                        >
                          <td>
                            <span className={`pill ${item.status}`}>
                              {item.status}
                            </span>
                          </td>

                          <td>
                            <strong>{item.name}</strong>
                            <small>{item.email}</small>
                          </td>

                          <td>
                            <strong>{item.subject}</strong>
                            <small className="message-preview">
                              {item.message}
                            </small>
                          </td>

                          <td>{date(item.createdAt)}</td>

                          <td>
                            <button
                              className="view-button"
                              onClick={() => {
                                setSelectedEnquiry(item);

                                if (item.status === 'unread') {
                                  markEnquiry(item._id, 'read');
                                }
                              }}
                            >
                              <Eye size={15} />
                              View
                            </button>

                            <button
                              className="no"
                              onClick={() => deleteEnquiry(item._id)}
                              title="Delete enquiry"
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}

                      {(data.items || []).length === 0 && (
                        <tr>
                          <td colSpan="5" className="empty-state">
                            <MessageSquare size={30} />
                            <strong>No enquiries found</strong>
                            <span>
                              Contact form submissions will appear here.
                            </span>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <p className="hint">
                  {data.total ?? 0} enquiries found.
                </p>
              </>
            )}
          </>
        )}

        {/* TIER MANAGEMENT */}

        {page === 'tiers' && (
          <div className="tier-list">
            {tiers.map(t => (
              <article key={t._id}>
                <div>
                  <h3>{t.name}</h3>
                  <p>{t.description}</p>
                  <small>
                    {t.isActive
                      ? 'Available for new registrations'
                      : 'Currently hidden from participants'}
                  </small>
                </div>

                <label>
                  Price per participant (₹)

                  <input
                    type="number"
                    min="0"
                    value={t.price}
                    onChange={e =>
                      setTiers(old =>
                        old.map(x =>
                          x._id === t._id
                            ? { ...x, price: e.target.value }
                            : x
                        )
                      )
                    }
                  />
                </label>

                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={t.isActive}
                    onChange={e =>
                      setTiers(old =>
                        old.map(x =>
                          x._id === t._id
                            ? { ...x, isActive: e.target.checked }
                            : x
                        )
                      )
                    }
                  />
                  Active
                </label>

                <button onClick={() => saveTier(t)}>
                  Save changes
                </button>
              </article>
            ))}
          </div>
        )}

        <p className="footer-note">
          RAIC Hackathon Admin · Registration is automatic;
          administrators verify payments and manage enquiries.
        </p>

      </main>
    </div>
  );
}
