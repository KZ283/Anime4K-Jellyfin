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

    /// <summary>Gets or sets a value indicating whether the WebGPU renderer makes the edges of lines darker.</summary>
    public bool DarkenLines { get; set; }

    /// <summary>Gets or sets a value indicating whether the WebGPU renderer makes lines thinner.</summary>
    public bool ThinLines { get; set; }

    public Renderer Renderer { get; set; } = Renderer.Auto;

    /// <summary>Gets or sets the maximum height of the picture in pixels. The value 0 means the height of the screen.</summary>
    public int MaxHeight { get; set; }
}
