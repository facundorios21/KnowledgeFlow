/** Public values: they end up in the browser. Never put a secret here. */
export const config = {
  apiUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  keycloak: {
    url: import.meta.env.VITE_KEYCLOAK_URL || 'http://localhost:8080',
    realm: import.meta.env.VITE_KEYCLOAK_REALM || 'KnowledgeFlow',
    clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID || 'knowledgeflow-frontend',
  },
};
