import { useEffect } from 'react';
import { useLocation } from 'wouter';

const SITE_ORIGIN = 'https://playjamaicanludi.com';

interface SeoMeta {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
}

const DEFAULT_SEO: SeoMeta = {
  title: 'Jamaican Ludi & Jamaican Draughts — Play Traditional Jamaican Board Games Online Free',
  description:
    'Play authentic Jamaican Ludi and Jamaican Draughts (checkers with Flying Kings) online free with friends or against the computer. Private rooms, classic Jamaican rules, no download required.',
  canonicalPath: '/',
};

function seoForPath(pathname: string): SeoMeta {
  const path = pathname.replace(/\/+$/, '') || '/';
  switch (path) {
    case '/':
      return DEFAULT_SEO;
    case '/draft':
      return {
        title: 'Jamaican Draughts Online — Play Free with Flying Kings & Friends',
        description:
          'Play traditional Jamaican Draughts (checkers) online free with friends or against the Grand Master computer. Forward and backward captures, Flying Kings, and mandatory capture rules.',
        canonicalPath: '/draft',
      };
    case '/draft/solo':
      return {
        title: 'Play Jamaican Draughts vs Computer — Free Solo Checkers Online',
        description:
          'Challenge Easy, Standard, Hard, or Grand Master computer opponents at authentic Jamaican Draughts with Flying Kings and backward captures right in your browser.',
        canonicalPath: '/draft/solo',
      };
    case '/demo':
      return {
        title: 'Play Jamaican Ludi Solo — Free Practice vs Computer Online',
        description:
          'Practice traditional Jamaican Ludi solo against computer opponents or try guided lessons on Kills, Blocks, Home Entrance Block, and racing to Heaven.',
        canonicalPath: '/demo',
      };
    case '/rules':
      return {
        title: 'Jamaican Ludi & Jamaican Draughts Rules — Official House Rules Guide',
        description:
          'Learn how to play traditional Jamaican Ludi (rolling a 6 to born, Kills, Blocks, Home Entrance Block, Heaven) and Jamaican Draughts (Flying Kings, backward captures, mandatory captures).',
        canonicalPath: '/rules',
      };
    case '/leaderboard':
      return {
        title: 'Jamaican Ludi Leaderboard — Top Online Players & Rankings',
        description:
          'View verified online Jamaican Ludi leaderboard standings, top win totals, and podium finishers.',
        canonicalPath: '/leaderboard',
      };
    case '/draft/leaderboard':
      return {
        title: 'Jamaican Draughts Leaderboard — Top Online Checkers Players',
        description:
          'See the top verified online Jamaican Draughts players, wins, and series standings.',
        canonicalPath: '/draft/leaderboard',
      };
    case '/download':
      return {
        title: 'Download Jamaican Ludi & Draughts App — Play on Mobile & Web',
        description:
          'Get Jamaican Ludi and Jamaican Draughts on your phone or play instantly in your mobile browser with no download required.',
        canonicalPath: '/download',
      };
    case '/privacy':
      return {
        title: 'Privacy Policy — Jamaican Ludi',
        description: 'How Jamaican Ludi handles guest rooms, optional player accounts, and advertising privacy.',
        canonicalPath: '/privacy',
      };
    case '/support':
      return {
        title: 'Support & Help — Jamaican Ludi & Draughts',
        description: 'Get help with Jamaican Ludi and Jamaican Draughts rooms, rules, and accounts.',
        canonicalPath: '/support',
      };
    default:
      if (
        path.startsWith('/room/')
        || path.startsWith('/draft/')
        || path.startsWith('/admin/')
        || path.startsWith('/sign-in')
        || path.startsWith('/sign-up')
        || path === '/profile'
        || path === '/user-portal'
        || path === '/my-record'
        || path === '/accomplishments'
        || path === '/draft/accomplishments'
        || path === '/feedback-inbox'
        || path === '/delete-account'
      ) {
        return {
          title: path.startsWith('/draft/') ? 'Jamaican Draughts Table — Play Online' : 'Jamaican Ludi — Online Table',
          description: DEFAULT_SEO.description,
          noindex: true,
        };
      }
      return DEFAULT_SEO;
  }
}

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function RouteSeo() {
  const [location] = useLocation();

  useEffect(() => {
    const meta = seoForPath(location);
    document.title = meta.title;
    setMeta('name', 'description', meta.description);
    setMeta('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');

    const canonicalUrl = `${SITE_ORIGIN}${meta.canonicalPath ?? '/'}`;
    setCanonical(canonicalUrl);
    setMeta('property', 'og:title', meta.title);
    setMeta('property', 'og:description', meta.description);
    setMeta('property', 'og:url', canonicalUrl);
    setMeta('name', 'twitter:title', meta.title);
    setMeta('name', 'twitter:description', meta.description);
  }, [location]);

  return null;
}
