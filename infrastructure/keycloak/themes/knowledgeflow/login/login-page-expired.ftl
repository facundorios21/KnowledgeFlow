<#import "template.ftl" as layout>
<@layout.registrationLayout; section>
  <#if section = "header">
    ${msg("pageExpiredTitle")}
  <#elseif section = "form">
    <p>${msg("pageExpiredMsg1")}</p>
    <p class="actions">
      <a id="loginRestartLink" class="button primary" href="${url.loginRestartFlowUrl}">${msg("pageExpiredRestart")}</a>
      <a id="loginContinueLink" class="button" href="${url.loginAction}">${msg("doContinue")}</a>
    </p>
  </#if>
</@layout.registrationLayout>
