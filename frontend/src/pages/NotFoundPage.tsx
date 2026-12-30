import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="not-found-page">
      <h1>404</h1>
      <p>The page you requested could not be found.</p>
      <Link to="/" className="nav-link">
        Return to System Status
      </Link>
    </div>
  );
}
