import { Navigate, useLocation } from 'react-router';

const StableRedirect = () => {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/', search, hash }} replace />;
};

export default StableRedirect;
