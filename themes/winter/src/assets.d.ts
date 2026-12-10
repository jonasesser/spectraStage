/** Image files of the theme are imported as their URL (the web build bundles them). */
declare module '*.webp' {
  const url: string;
  export default url;
}
