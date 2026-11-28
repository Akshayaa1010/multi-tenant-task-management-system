import { useCallback, useRef, useState } from 'react';
import api from '../../api/axios';
import { useToast } from '../feedback/FeedbackProvider';
import { useClickOutside } from '../../hooks/useClickOutside';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';
import { PRIORITY_TAG, canEditFully, canEditStatus, formatDue, isOverdue } from './taskUtils';

// Attachments need the session cookie, so fetch them as a blob instead of linking directly
async function downloadAttachment(task, file, toast) {
  try {
    const response = await api.get(
      `/tasks/${task.id}/attachments/${encodeURIComponent(file.filename)}`,
      { responseType: 'blob' }
    );
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.originalname || file.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    toast.error('Could not download this attachment.');
  }
}

const TaskCard = ({ task, user, onEdit, onDelete, dragging, onDragStart, onDragEnd }) => {
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const menuRef = useRef(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useClickOutside(menuRef, closeMenu, menuOpen);

  const canEdit = canEditStatus(user, task);
  const canDelete = canEditFully(user, task);
  const files = task.attachments || [];

  return (
    <article
      className={`task-card${dragging ? ' dragging' : ''}`}
      draggable={canEdit}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(task);
      }}
      onDragEnd={onDragEnd}
    >
      <div className="task-card-top">
        <span className={`tag ${PRIORITY_TAG[task.priority]}`}>{task.priority} priority</span>
        {(canEdit || canDelete) && (
          <div className="card-menu" ref={menuRef}>
            <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setMenuOpen(o => !o)} aria-label={`Actions for ${task.title}`} aria-expanded={menuOpen}>
              <Icon name="more" size={18} />
            </button>
            {menuOpen && (
              <div className="dropdown" role="menu">
                {canEdit && (
                  <button className="dropdown-item" role="menuitem" onClick={() => { setMenuOpen(false); onEdit(task); }}>
                    <Icon name="edit" size={16} /> {canDelete ? 'Edit task' : 'Update status'}
                  </button>
                )}
                {canDelete && (
                  <button className="dropdown-item danger" role="menuitem" onClick={() => { setMenuOpen(false); onDelete(task); }}>
                    <Icon name="trash" size={16} /> Delete
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <h3 className="task-title">{task.title}</h3>
        {task.description && <p className="task-desc">{task.description}</p>}
      </div>

      {task.due_date && (
        <div className={`due row${isOverdue(task) ? ' overdue' : ''}`}>
          <Icon name="calendar" size={14} />
          {isOverdue(task) ? 'Overdue · ' : 'Due '}{formatDue(task.due_date)}
        </div>
      )}

      {showFiles && files.length > 0 && (
        <div className="attachments">
          {files.map(file => (
            <button key={file.filename} type="button" className="attachment-chip" onClick={() => downloadAttachment(task, file, toast)}>
              {file.originalname}
            </button>
          ))}
        </div>
      )}

      <div className="task-meta">
        {task.assigned_to ? (
          <div className="avatar-stack">
            <Avatar name={task.assigned_to_name} email={task.assigned_to_email} title={`Assigned to ${task.assigned_to_name || task.assigned_to_email}`} />
          </div>
        ) : (
          <span>Unassigned</span>
        )}
        <span className="spacer" />
        <button
          type="button"
          className="row"
          onClick={() => setShowFiles(s => !s)}
          disabled={!files.length}
          aria-label={`${files.length} attachment${files.length === 1 ? '' : 's'}`}
        >
          <Icon name="paperclip" size={14} /> {files.length}
        </button>
      </div>
    </article>
  );
};

export default TaskCard;
