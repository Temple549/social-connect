const SENSITIVE_PARAMETERS = /([?&](?:code|state|token|access_token|input_token|error_description)=)[^&#]*/gi;

/** Remove credentials and outside free text from a URL before it is logged. */
export function redactUrl(url: string): string {
  return url.replace(SENSITIVE_PARAMETERS, '$1[redacted]');
}
