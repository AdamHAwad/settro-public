import {
  type AnchorHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { buildTrackedAppHref } from '../lib/acquisition';

type AppAttributionLinkProps = Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  'href'
> & {
  children: ReactNode;
  targetHref: string;
  style?: CSSProperties;
};

export default function AppAttributionLink({
  children,
  targetHref,
  ...props
}: AppAttributionLinkProps) {
  const location = useLocation();
  const [href, setHref] = useState(targetHref);

  useEffect(() => {
    setHref(buildTrackedAppHref(targetHref));
  }, [location.pathname, location.search, targetHref]);

  return (
    <a {...props} href={href}>
      {children}
    </a>
  );
}

