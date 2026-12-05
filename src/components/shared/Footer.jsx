import { Link } from "react-router-dom";

// Site footer. `slim` = the one-line bar under every page (App.jsx).
export function Footer({ slim = false }) {
  if (slim) {
    return (
      <footer className="app-footer">
        <Link to="/terms">Terms</Link>
        <span className="site-footer-sep">·</span>
        <Link to="/privacy">Privacy</Link>
        <span className="site-footer-sep">·</span>
        <a href="mailto:enayathsheik@gmail.com">Contact</a>
        <span className="site-footer-sep">·</span>
        <span>© {new Date().getFullYear()} TIN</span>
      </footer>
    );
  }
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">T<em>I</em>N</div>
        <div className="site-footer-links">
          <a href="mailto:enayathsheik@gmail.com">Contact</a>
          <span className="site-footer-sep">·</span>
          <Link to="/privacy">Privacy</Link>
          <span className="site-footer-sep">·</span>
          <Link to="/terms">Terms</Link>
        </div>
        <div className="site-footer-copy">© {new Date().getFullYear()} TIN — Trade Interface Network</div>
      </div>
    </footer>
  );
}
