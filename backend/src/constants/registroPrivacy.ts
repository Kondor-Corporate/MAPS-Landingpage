/**
 * Versión vigente del texto de consentimiento de privacidad que acepta el
 * productor durante el autorregistro. La decide el servidor al persistir; el
 * cliente sólo puede enviar `consentimiento: true` y no elige esta versión.
 * Incrementar cuando ese texto cambie de forma sustancial.
 */
export const REGISTRO_PRIVACY_VERSION = '1';
