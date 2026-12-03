/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens mirror the naming conventions used in web artifacts (index.css)
 * so that multi-artifact projects share a cohesive visual identity.
 *
 * Replace the placeholder values below with values that match the project's
 * brand. If a sibling web artifact exists, read its index.css and convert the
 * HSL values to hex so both artifacts use the same palette.
 *
 * To add dark mode, add a `dark` key with the same token names.
 * The useColors() hook will automatically pick it up.
 */

const colors = {
  light: {
    // Legacy aliases (kept for backward compatibility)
    text: '#142622',
    tint: '#156a4b',

    // Core surfaces
    background: '#f4f2e9',
    foreground: '#142622',
    ink: '#142622',
    paper: '#fff9e8',
    board: '#e9e6d7',
    gold: '#f2bd54',
    errorSurface: '#ffe8df',
    // Quick Match public tables: Port Royal sea-glass
    sea: '#1c7a78',
    seaSoft: '#cdebe6',
    online: '#1f8a4c',
    offline: '#a89a86',

    // Cards / elevated surfaces
    card: '#fffdf5',
    cardForeground: '#142622',

    // Primary action color (buttons, links, active states)
    primary: '#156a4b',
    primaryForeground: '#fff9e8',

    // Secondary / less-emphasis interactive surfaces
    secondary: '#e4ead8',
    secondaryForeground: '#156a4b',

    // Muted / subdued elements (dividers, timestamps, placeholders)
    muted: '#e4ead8',
    mutedForeground: '#587069',

    // Accent highlights (badges, selected items, focus rings)
    accent: '#f2bd54',
    accentForeground: '#142622',

    // Destructive actions (delete, error states)
    destructive: '#a52c2c',
    destructiveForeground: '#fff9e8',

    // Borders and input outlines
    border: '#d9e0d4',
    input: '#d9e0d4',
  },

  // Border radius (in px). Sync from the sibling web artifact's --radius
  // CSS variable. This value applies to cards, buttons, inputs, and modals.
  radius: 14,
};

export default colors;
