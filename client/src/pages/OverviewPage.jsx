import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useOrganizations, usePlatformStats } from '../hooks/usePlatformData';
import OrganizationList from '../components/dashboard/OrganizationList';
import { Donut, Tile } from '../components/tasks/BoardSidePanel';
import Icon from '../components/ui/Icon';
import { usePageTitle } from '../hooks/usePageTitle';

const EVENT_TAG = { SECURITY_ALERT: 'tag-red', TENANT_CREATE: 'tag-green', TENANT_SUSPEND: 'tag-orange' };

/** Super admin home: platform totals, newest tenants, latest security events. */
const OverviewPage = () => {
  usePageTitle('Platform overview');
  const { user } = useAuth();
  const { data: stats } = usePlatformStats();
  const { data: orgs = [], isLoading: orgsLoading } = useOrganizations();

  const { data: metrics } = useQuery({
    queryKey: ['superaudit-metrics'],
    queryFn: async () => (await api.get('/superaudit/live-metrics')).data,
  });

  const { data: events = [] } = useQuery({
    queryKey: ['superadmin-audit-logs', ''],
    queryFn: async () => (await api.get('/superadmin/audit-logs')).data,
  });

  const newest = [...orgs].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  const total = stats?.totalOrganizations || 0;
  const activePercent = total ? Math.min(100, Math.round(((metrics?.activeTenantsCount || 0) / total) * 100)) : 0;

  return (
    <main className="content">
      <div className="stack">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h1 className="panel-title">Platform overview</h1>
              <p className="page-subtitle">Welcome back, {user.name}</p>
            </div>
          </div>
          <div className="tiles tiles-wide">
            <Tile label="Organizations" value={total} color="blue" />
            <Tile label="Admins" value={stats?.totalAdmins ?? 0} color="orange" />
            <Tile label="Members" value={stats?.totalMembers ?? 0} color="pink" />
            <Tile label="Alerts (1h)" value={metrics?.securityAlertsCount ?? 0} color="violet" />
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="section-title">Newest organizations</h2>
            <span className="spacer" />
            <Link to="/organizations" className="link">View all</Link>
          </div>
          {orgsLoading
            ? <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
            : <OrganizationList orgs={newest} ownOrgId={user.orgId} />}
        </section>
      </div>

      <aside className="side-panel">
        <section className="panel">
          <div className="org-card">
            <div>
              <div className="eyebrow">Platform</div>
              <div className="org-name">{user.orgName}</div>
            </div>
            <div className="org-icon"><Icon name="shield" size={22} /></div>
          </div>
          <Donut percent={activePercent} caption="active in 30 days" />
        </section>

        <section className="panel">
          <div className="panel-header" style={{ marginBottom: 8 }}>
            <h2 className="section-title">Security events</h2>
            <span className="spacer" />
            <Link to="/security-audit" className="link">Open log</Link>
          </div>
          {events.length === 0 ? (
            <p className="muted">No events yet.</p>
          ) : events.slice(0, 5).map(e => (
            <div key={e.id} className="info-row" style={{ alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <span className={`tag ${EVENT_TAG[e.event_type] || 'tag-blue'}`}>{e.event_type.replace(/_/g, ' ').toLowerCase()}</span>
                <div className="small soft truncate" style={{ marginTop: 6 }}>{e.performed_by}</div>
                <div className="small muted">{new Date(e.created_at).toLocaleString()}</div>
              </div>
            </div>
          ))}
        </section>
      </aside>
    </main>
  );
};

export default OverviewPage;
