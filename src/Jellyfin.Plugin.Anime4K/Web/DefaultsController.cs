using Jellyfin.Plugin.Anime4K.Configuration;
using MediaBrowser.Common.Plugins;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Anime4K.Web;

/// <summary>Sends the settings of the administrator to the browser part.</summary>
[ApiController]
[AllowAnonymous] // The browser part starts before the user signs in. These settings contain no private data.
[Route("Anime4K/defaults")]
public sealed class DefaultsController(IPluginManager pluginManager) : ControllerBase
{
    [HttpGet]
    [ResponseCache(NoStore = true)]
    public ActionResult<PluginConfiguration> GetDefaults() =>
        pluginManager.Plugins.Select(plugin => plugin.Instance).OfType<Plugin>().First().Configuration;
}
