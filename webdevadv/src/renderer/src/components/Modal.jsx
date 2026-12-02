import '../assets/globals.css'
import '../assets/modal.css';

export default function Modal({ title, subtitle = '', onClose, footer, children, action, pending = false }) {
  return (
    <div className="modal-overlay">
      <div className="modal-container" onClick={e => e.stopPropagation()}>

        <div className="modal-header">
          <div>
            <div className={`modal-title-group`}>
              <h3>{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          <button className="modal-close" type="button" aria-label="Close" onClick={onClose} disabled={pending}>
            x
          </button>
        </div>

        <form id="modal-form" action={action}>
          <div className="modal-form-items">
            {children}
          </div>
        </form>

        <div className="modal-footer">
          {footer}
        </div>

      </div>
    </div>
  );
}
