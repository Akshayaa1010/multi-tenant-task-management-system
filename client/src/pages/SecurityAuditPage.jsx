import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../api/axios';
import { socket, connectSocket } from '../api/socket';
import { useOrganizations } from '../hooks/usePlatformData';
import { usePageTitle } from '../hooks/usePageTitle';

const EVENT_TAG = { SECURITY_ALERT: 'tag-red', TENANT_CREATE: 'tag-green', TENANT_SUSPEND: 'tag-orange', LOGIN: 'tag-blue' };

const fmt = (d) => new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Super admin: platform-wide security events, updated live over the WebSocket. */
const SecurityAuditPage = () => {
  usePageTitle('Security log');
  const [logs, setLogs] = useState([]);
  const [selectedTenant, setSelectedTenant] = useState('');
  const [live, setLive] = useState(socket.connected);

  const { data: initialLogs, isLoading } = useQuery({
    queryKey: ['superadmin-audit-logs', selectedTenant],
    queryFn: async () =>
      (await api.get(`/superadmin/audit-logs${selectedTenant ? `?tenant=${encodeURIComponent(selectedTenant)}` : ''}`)).data,
  });

  const { data: tenants = [] } = useOrganizations();

  useEffect(() => {
    if (initialLogs) setLogs(initialLogs);
  }, [initialLogs]);

  useEffect(() => {
    connectSocket();

    const onLog = (newLog) => {
      setLogs((prev) => {
        // If a tenant filter is active, only add matching events
        if (selectedTenant && newLog.tenant_name !== selectedTenant) return prev;
        return [newLog, ...prev].slice(0, 100); // Keep last 100
      });
    };
    const onConnect = () => setLive(true);
    const onDisconnect = () => setLive(false);

    socket.on('new_system_audit_log', onLog);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('new_system_audit_log', onLog);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [selectedTenant]);

  return (
    <main className="content single">
      <section className="panel">
        <div className="panel-header">
          <div>
            <h1 className="panel-title">Security log</h1>
            <p className="page-subtitle">Platform-wide sign-ins, alerts and tenant changes</p>
          </div>
          <span className="spacer" />
          <span className={`live-pill${live ? '' : ' off'}`}>{live ? 'Live' : 'Reconnecting…'}</span>
        </div>

        <div className="toolbar">
          <div className="field">
            <label htmlFor="tenant-filter">Organization</label>
            <select id="tenant-filter" value={selectedTenant} onChange={(e) => setSelectedTenant(e.target.value)} className="select">
              <option value="">All events</option>
              <option value="Platform">Platform (sign-ins and alerts)</option>
              {tenants.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="empty"><div className="spinner" style={{ margin: '0 auto' }} /></div>
        ) : logs.length === 0 ? (
          <p className="empty">No security events found.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Event</th>
                  <th>Organization</th>
                  <th>User</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmt(log.created_at)}</td>
                    <td>
                      <span className={`tag ${EVENT_TAG[log.event_type] || 'tag-blue'}`}>
                        {log.event_type.replace(/_/g, ' ').toLowerCase()}
                      </span>
                    </td>
                    <td className="person-name">{log.tenant_name || '—'}</td>
                    <td className="soft">{log.performed_by}</td>
                    <td className="soft">{log.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
};

export default SecurityAuditPage;
