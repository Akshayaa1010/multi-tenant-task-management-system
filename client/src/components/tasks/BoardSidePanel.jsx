import { Link } from 'react-router-dom';
import Icon from '../ui/Icon';
import { isOrgAdmin, parseDate } from './taskUtils';

/** Completion ring: a pale outer halo plus the progress arc, as in the design. */
export const Donut = ({ percent, caption }) => {
  const r = 70;
  const circumference = 2 * Math.PI * r;
  return (
    <div className="donut" role="img" aria-label={`${percent}% ${caption}`}>
      <svg viewBox="0 0 190 190">
        <circle cx="95" cy="95" r="90" fill="var(--violet-soft)" />
        <circle cx="95" cy="95" r={r} fill="var(--surface)" stroke="var(--primary-track)" strokeWidth="12" />
        <circle
          cx="95" cy="95" r={r} fill="none"
          stroke="var(--primary)" strokeWidth="12" strokeLinecap="round"
          strokeDasharray={`${(percent / 100) * circumference} ${circumference}`}
        />
      </svg>
      <div className="donut-label">
        <div>
          <div className="donut-value">{percent}%</div>
          <div className="small muted">{caption}</div>
        </div>
      </div>
    </div>
  );
};

export const Tile = ({ label, value, color }) => (
  <div className={`tile tile-${color}`}>
    <div className="tile-label">{label}</div>
    <div className="tile-value"><span>{value}</span></div>
  </div>
);

const BoardSidePanel = ({ user, tasks = [] }) => {
  const count = (status) => tasks.filter(t => t.status === status).length;
  const done = count('done');
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  const nextDue = tasks
    .filter(t => t.due_date && t.status !== 'done')
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];

  const myOpen = tasks.filter(t => t.assigned_to === user.userId && t.status !== 'done').length;

  return (
    <aside className="side-panel">
      <section className="panel">
        <div className="org-card">
          <div>
            <div className="eyebrow">Organization</div>
            <div className="org-name">{user.orgName}</div>
          </div>
          <div className="org-icon"><Icon name="team" size={22} /></div>
        </div>

        <Donut percent={percent} caption="completed" />

        <h2 className="section-title" style={{ margin: '24px 0 14px' }}>
          {isOrgAdmin(user) ? 'Tasks' : 'Your tasks'}
        </h2>
        <div className="tiles">
          <Tile label="Total" value={tasks.length} color="blue" />
          <Tile label="Completed" value={done} color="orange" />
          <Tile label="In progress" value={count('in_progress')} color="pink" />
          <Tile label="To do" value={count('todo')} color="violet" />
        </div>
      </section>

      <section className="panel" style={{ padding: '10px 24px' }}>
        <div className="info-row">
          <div className="info-icon violet"><Icon name="clock" /></div>
          <div className="truncate">
            <div className="small muted">
              {nextDue
                ? parseDate(nextDue.due_date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
                : 'Next deadline'}
            </div>
            <div className="person-name truncate">{nextDue ? nextDue.title : 'No upcoming deadlines'}</div>
          </div>
        </div>

        {isOrgAdmin(user) ? (
          <Link to="/audit" className="info-row">
            <div className="info-icon blue"><Icon name="file" /></div>
            <div>
              <div className="small muted">Audit log</div>
              <div className="person-name">Review recent activity</div>
            </div>
            <span className="spacer" />
            <Icon name="chevronDown" size={18} style={{ transform: 'rotate(-90deg)' }} />
          </Link>
        ) : (
          <div className="info-row">
            <div className="info-icon blue"><Icon name="user" /></div>
            <div>
              <div className="small muted">Assigned to you</div>
              <div className="person-name">{myOpen} open task{myOpen === 1 ? '' : 's'}</div>
            </div>
          </div>
        )}
      </section>
    </aside>
  );
};

export default BoardSidePanel;
