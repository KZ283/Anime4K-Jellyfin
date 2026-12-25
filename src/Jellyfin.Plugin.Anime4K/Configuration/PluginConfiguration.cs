using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.Anime4K.Configuration;

/// <summary>The presets of Anime4K. The browser part uses the same names.</summary>
public enum Preset
{
    A,
    B,
    C,
    AA,
    BB,
    CA,
}

/// <summary>The renderers that a user can select. The browser part uses the same names.</summary>
public enum Renderer
{
    Auto,
    WebGPU,
    WebGL,
}

/// <summary>The values that apply until a user selects a different value in the player.</summary>
public class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; }

    public Preset Preset { get; set; } = Preset.A;

    public Renderer Renderer { get; set; } = Renderer.Auto;

    /// <summary>Gets or sets the maximum height of the picture in pixels. The value 0 means the height of the screen.</summary>
    public int MaxHeight { get; set; }
}
