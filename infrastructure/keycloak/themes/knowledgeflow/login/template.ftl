<#--
  Page shell shared by every Keycloak login screen. It mirrors frontend/src/pages/Welcome.tsx.
  Keep the macro's name and parameters: Keycloak's own forms call it.
-->
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html lang="${(locale.currentLanguageTag)!'es'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${msg("loginTitle", (realm.displayName!''))}</title>
  <link rel="icon" href="${url.resourcesPath}/img/icon.svg" type="image/svg+xml">
  <#list properties.styles?split(' ') as style>
  <link href="${url.resourcesPath}/${style}" rel="stylesheet">
  </#list>
  <#if scripts??>
    <#list scripts as script>
  <script src="${script}"></script>
    </#list>
  </#if>
  <#-- Continue when the person signs in from another tab, and reload a form that is no longer valid -->
  <script type="module">
    <#outputformat "JavaScript">
    import { startSessionPolling } from ${(url.resourcesPath + "/js/authChecker.js")?c};

    startSessionPolling(${url.ssoLoginInOtherTabsUrl?c});
    </#outputformat>
  </script>
  <#if authenticationSession??>
  <script type="module">
    <#outputformat "JavaScript">
    import { checkAuthSession } from ${(url.resourcesPath + "/js/authChecker.js")?c};

    checkAuthSession(${authenticationSession.authSessionIdHash?c});
    </#outputformat>
  </script>
  </#if>
</head>
<body>
<div class="shell">
  <main>
    <p class="brand">Knowledge<mark>Flow</mark></p>

    <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
      <#nested "show-username">
      <h1 id="kc-page-title"><#nested "header"></h1>
      <p class="attempted">
        <strong id="kc-attempted-username">${auth.attemptedUsername}</strong>
        <a id="reset-login" href="${url.loginRestartFlowUrl}">${msg("restartLoginTooltip")}</a>
      </p>
    <#else>
      <h1 id="kc-page-title"><#nested "header"></h1>
    </#if>
    <#if displayRequiredFields>
      <p class="muted">* ${msg("requiredFields")}</p>
    </#if>

    <#-- A warning to complete an action is noise when the person started that action -->
    <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
      <p class="notice ${message.type}" role="alert">${kcSanitize(message.summary)?no_esc}</p>
    </#if>

    <#nested "form">

    <#if auth?has_content && auth.showTryAnotherWayLink()>
      <form action="${url.loginAction}" method="post">
        <input type="hidden" name="tryAnotherWay" value="on">
        <button class="block" type="submit">${msg("doTryAnotherWay")}</button>
      </form>
    </#if>

    <#nested "socialProviders">

    <#if displayInfo>
      <div class="info"><#nested "info"></div>
    </#if>
  </main>

  <figure class="sample" aria-label="${msg("sampleLabel")}">
    <p class="bubble">${msg("sampleQuestion")}</p>
    <p class="reply">${msg("sampleAnswer")}</p>
    <blockquote>
      ${msg("sampleSourceTitle")} <mark>${msg("sampleSourceQuote")}</mark> ${msg("sampleSourceRest")}
      <footer>${msg("sampleSourceName")}</footer>
    </blockquote>
    <figcaption>${msg("sampleCaption")}</figcaption>
  </figure>
</div>
</body>
</html>
</#macro>
