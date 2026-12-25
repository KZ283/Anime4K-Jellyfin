using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.Anime4K;

/// <summary>Tells Jellyfin the identity of the plugin.</summary>
/// <remarks>
/// The generic base class is necessary, although the plugin has no settings. Only this class sets the plugin version,
/// and Jellyfin disables a plugin without a version at the next start.
/// </remarks>
public sealed class Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
    : BasePlugin<BasePluginConfiguration>(applicationPaths, xmlSerializer)
{
    public override string Name => "Anime4K";

    public override string Description => "Upscales anime in real time in the web player, on the GPU of the viewer.";

    public override Guid Id { get; } = new("e1d6143e-b2e8-4ffc-a277-4b17ab1d1b4c");
}
