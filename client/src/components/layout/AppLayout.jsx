import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useConfirm, useToast } from '../feedback/FeedbackProvider';
import { useClickOutside } from '../../hooks/useClickOutside';
import { socket, connectSocket } from '../../api/socket';
import Icon from '../ui/Icon';
import Logo from '../ui/Logo';
import Avatar from '../ui/Avatar';

const ROLE_LABELS = { super_admin: 'Platform admin', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

function navItems(role) {
  if (role === 'super_admin') {
    return [
      { to: '/dashboard', icon: 'home', label: 'Overview' },
      { to: '/organizations', icon: 'building', label: 'Organizations' },
      { to: '/security-audit', icon: 'shield', label: 'Security log' },
    ];
  }
  const items = [{ to: '/dashboard', icon: 'home', label: 'Task board' }];
  if (role === 'admin') {
    items.push({ to: '/members', icon: 'users', label: 'Members' });
    items.push({ to: '/audit', icon: 'file', label: 'Audit log' });
  }
  return items;
}

// Pages that read ?q= from the URL and filter their own list
const SEARCHABLE = ['/dashboard', '/members', '/organizations'];

const AppLayout = () => {
  const { user, logout } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // Close the mobile drawer after navigating
  useEffect(() => { setNavOpen(false); }, [location.pathname]);

  return (
    <div className={`app${navOpen ? ' nav-open' : ''}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-logo" title="Tenantly"><Logo /></div>
        <nav className="sidebar-nav">
          {navItems(user.role).map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
              data-label={item.label}
              aria-label={item.label}
            >
              <Icon name={item.icon} />
            </NavLink>
          ))}
        </nav>
        <button className="sidebar-link" onClick={logout} data-label="Sign out" aria-label="Sign out">
          <Icon name="logout" />
        </button>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setNavOpen(o => !o)} aria-label="Toggle navigation">
            <Icon name="menu" />
          </button>
          <SearchBox role={user.role} />
          <div className="spacer" />
          <NotificationBell />
          <div className="topbar-divider" />
          <UserMenu />
        </header>
        <Outlet />
      </div>
    </div>
  );
};

/** Filters the current page (or jumps to the main list) via ?q=. */
const SearchBox = ({ role }) => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const searchable = SEARCHABLE.includes(pathname);
  const [value, setValue] = useState(searchable ? params.get('q') || '' : '');

  useEffect(() => { if (!searchable) setValue(''); }, [searchable]);

  const update = (q) => {
    setValue(q);
    if (searchable) {
      setParams(q ? { q } : {}, { replace: true });
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!searchable && value) {
      navigate(`${role === 'super_admin' ? '/organizations' : '/dashboard'}?q=${encodeURIComponent(value)}`);
    }
  };

  const placeholder = role === 'super_admin' ? 'Search organizations' : pathname === '/members' ? 'Search members' : 'Search tasks';

  return (
    <form className="search" role="search" onSubmit={submit}>
      <Icon name="search" size={18} />
      <label htmlFor="global-search" className="visually-hidden">Search</label>
      <input id="global-search" value={value} onChange={e => update(e.target.value)} placeholder={placeholder} />
    </form>
  );
};

/** Tasks assigned to you (live, this session). */
const NotificationBell = () => {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);

  useEffect(() => {
    connectSocket();
    // Full task objects only arrive in the user's private room
    const onAssigned = (task) => {
      if (!task?.title || task.assigned_to !== user.userId) return;
      setItems(list => [{ id: `${task.id}-${Date.now()}`, title: task.title, at: new Date() }, ...list].slice(0, 10));
      setUnread(n => n + 1);
    };
    socket.on('task_assigned', onAssigned);
    return () => socket.off('task_assigned', onAssigned);
  }, [user.userId]);

  const toggle = () => {
    setOpen(o => !o);
    setUnread(0);
  };

  return (
    <div className="user-menu" ref={ref}>
      <button className="icon-btn" onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} new` : ''}`} aria-expanded={open}>
        <Icon name="bell" />
        {unread > 0 && <span className="dot">{unread}</span>}
      </button>
      {open && (
        <div className="dropdown" style={{ minWidth: 280 }}>
          <div className="dropdown-header"><strong>Notifications</strong></div>
          {items.length === 0 ? (
            <p className="notification muted">Tasks assigned to you will show up here.</p>
          ) : items.map(n => (
            <div key={n.id} className="notification">
              <div><strong>New task:</strong> {n.title}</div>
              <div className="small muted">{n.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const UserMenu = () => {
  const { user, logout, logoutAll } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);

  const handleLogoutAll = async () => {
    setOpen(false);
    const ok = await confirm({
      title: 'Sign out everywhere?',
      message: 'This ends your session on every device and browser, including this one.',
      confirmLabel: 'Sign out everywhere',
      danger: true,
    });
    if (!ok) return;
    await logoutAll();
    toast.info('Signed out of all devices.');
  };

  return (
    <div className="user-menu" ref={ref}>
      <button className="user-menu-btn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="menu">
        <Avatar name={user.name} email={user.email} size="lg" />
        <span className="user-menu-name">{user.name || user.email}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="dropdown" role="menu">
          <div className="dropdown-header">
            <div className="person-name">{user.name}</div>
            <div className="small muted">{user.email}</div>
            <div className="small muted">{ROLE_LABELS[user.role]} · {user.orgName}</div>
          </div>
          <button className="dropdown-item" role="menuitem" onClick={logout}>
            <Icon name="logout" size={18} /> Sign out
          </button>
          <button className="dropdown-item danger" role="menuitem" onClick={handleLogoutAll}>
            <Icon name="devices" size={18} /> Sign out everywhere
          </button>
        </div>
      )}
    </div>
  );
};

export default AppLayout;
