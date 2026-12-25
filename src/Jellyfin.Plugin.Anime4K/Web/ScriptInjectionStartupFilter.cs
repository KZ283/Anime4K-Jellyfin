using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;

namespace Jellyfin.Plugin.Anime4K.Web;

/// <summary>
/// Puts <see cref="ScriptInjectionMiddleware"/> before the middleware of Jellyfin.
/// Jellyfin sends its web files early, so later middleware does not receive these requests.
/// </summary>
internal sealed class ScriptInjectionStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.UseMiddleware<ScriptInjectionMiddleware>();
        next(app);
    };
}
