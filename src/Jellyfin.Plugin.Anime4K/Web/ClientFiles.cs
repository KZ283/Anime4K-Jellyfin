using System.Reflection;

namespace Jellyfin.Plugin.Anime4K.Web;

/// <summary>Gives access to the browser files that the build embeds in the plugin.</summary>
internal static class ClientFiles
{
    public const string RoutePrefix = "Anime4K/client";
    public const string EntryFile = "main.js";

    private static readonly Assembly _assembly = typeof(ClientFiles).Assembly;

    /// <summary>Gets a value that changes with each build, so that browsers do not use an old file.</summary>
    public static string Version { get; } = _assembly.ManifestModule.ModuleVersionId.ToString("N");

    /// <summary>Opens a file, or returns <see langword="null"/> if it does not exist.</summary>
    public static Stream? Open(string fileName) => _assembly.GetManifestResourceStream($"client/{fileName}");
}
