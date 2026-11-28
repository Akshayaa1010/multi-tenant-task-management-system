import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganizations } from '../hooks/usePlatformData';
import OrganizationList from '../components/dashboard/OrganizationList';
import { usePageTitle } from '../hooks/usePageTitle';

/** Super admin: every tenant on the platform. */
const OrganizationsPage = () => {
  usePageTitle('Organizations');
  const { user } = useAuth();
  const [params] = useSearchParams();
  const search = (params.get('q') || '').trim().toLowerCase();
  const { data: orgs = [], isLoading } = useOrganizations();

  const visible = useMemo(() => orgs.filter(o =>
    !search || [o.name, o.admin_name, o.admin_email].some(v => v?.toLowerCase().includes(search))
  ), [orgs, search]);

  return (
    <main className="content single">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title">Organizations</h1>
            <p className="page-subtitle">{orgs.length} tenant{orgs.length === 1 ? '' : 's'} on the platform</p>
          </div>
        </div>
        {isLoading ? (
          <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : (
          <OrganizationList
            orgs={visible}
            ownOrgId={user.orgId}
            emptyText={search ? 'No organizations match your search.' : 'No organizations yet.'}
          />
        )}
      </section>
    </main>
  );
};

export default OrganizationsPage;
