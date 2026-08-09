import { Alert, Button, Link } from "@trussworks/react-uswds";
import { loginUrl, type AuthUser } from "../api";

type Props = {
  user: AuthUser | null;
  authRequired: boolean;
  loading: boolean;
  onLogout: () => void;
  inverse?: boolean;
};

export default function AuthBar({
  user,
  authRequired,
  loading,
  onLogout,
  inverse = false,
}: Props) {
  if (loading) {
    return (
      <p className={`auth-bar margin-0 ${inverse ? "auth-bar--inverse" : ""}`}>
        Checking sign-in…
      </p>
    );
  }

  if (authRequired && !user) {
    return (
      <div className="auth-bar-login">
        <Alert type="info" headingLevel="h2" heading="Sign in required">
          Sign in with Google to review alcohol labels.
        </Alert>
        <p className="margin-top-2">
          <Link className="usa-button" href={loginUrl()}>
            Sign in with Google
          </Link>
        </p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className={`auth-bar ${inverse ? "auth-bar--inverse" : ""}`}>
      <span className="auth-user">
        {user.picture_url ? (
          <img src={user.picture_url} alt="" className="auth-avatar" width={28} height={28} />
        ) : null}
        <span>{user.name || user.email}</span>
      </span>
      <Button type="button" outline={inverse} secondary={!inverse} onClick={onLogout}>
        Sign out
      </Button>
    </div>
  );
}
