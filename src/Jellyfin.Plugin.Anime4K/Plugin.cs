using Jellyfin.Plugin.Anime4K.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.Anime4K;

/// <summary>Tells Jellyfin the identity, the settings and the dashboard page of the plugin.</summary>
public sealed class Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
    : BasePlugin<PluginConfiguration>(applicationPaths, xmlSerializer), IHasWebPages
{
    public override string Name => "Anime4K";

    public override string Description => "Upscales anime in real time in the web player, on the GPU of the viewer.";

    public override Guid Id { get; } = new("e1d6143e-b2e8-4ffc-a277-4b17ab1d1b4c");

    public IEnumerable<PluginPageInfo> GetPages() =>
    [
        new() { Name = Name, EmbeddedResourcePath = "configuration/page.html" },
    ];
}
