
import { Context } from "@deepseek-ai/cordis";
/** English and Chinese E2B settings copy. */
type E2bSettingsKey = 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'apiKeyRef' | 'apiKeyRefHint' | 'invalidApiKeyRef' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout';
declare const NS = "settings.e2bSandbox";
declare const inject: string[];
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy for the E2B settings page. */
    'settings.e2bSandbox': E2bSettingsKey;
  }
}
/** Register the E2B settings card after Agent presets for an active Host configuration. */
declare function apply(ctx: Context): void;
export { NS, apply, inject };

//# sourceMappingURL=client.d.ts.map