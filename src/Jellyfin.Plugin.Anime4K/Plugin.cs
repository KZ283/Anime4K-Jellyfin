using MediaBrowser.Common.Plugins;

namespace Jellyfin.Plugin.Anime4K;

/// <summary>Tells Jellyfin the identity of the plugin.</summary>
public sealed class Plugin : BasePlugin
{
    public override string Name => "Anime4K";

    public override string Description => "Upscales anime in real time in the web player, on the GPU of the viewer.";

    public override Guid Id { get; } = new("e1d6143e-b2e8-4ffc-a277-4b17ab1d1b4c");
}
