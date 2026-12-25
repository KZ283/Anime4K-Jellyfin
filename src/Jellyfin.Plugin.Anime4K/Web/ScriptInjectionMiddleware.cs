using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.Anime4K.Web;

/// <summary>
/// Adds the script of the plugin to the start page of Jellyfin Web.
/// The page changes only in memory, so the files of Jellyfin stay the same.
/// </summary>
internal sealed class ScriptInjectionMiddleware(RequestDelegate next)
{
    // The address is relative to "/web/", so it is also correct when Jellyfin has a base URL.
    private static readonly string _scriptTag =
        $"""<script type="module" src="../{ClientFiles.RoutePrefix}/{ClientFiles.EntryFile}?v={ClientFiles.Version}"></script>""";

    public Task InvokeAsync(HttpContext context) =>
        IsStartPage(context.Request) ? SendStartPageAsync(context) : next(context);

    private static bool IsStartPage(HttpRequest request)
    {
        var path = request.Path.Value;
        return HttpMethods.IsGet(request.Method)
            && path is not null
            && (path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
                || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase));
    }

    private async Task SendStartPageAsync(HttpContext context)
    {
        RequestFullPage(context.Request.Headers);

        var response = context.Response;
        var originalBody = response.Body;
        using var page = new MemoryStream();
        response.Body = page;
        try
        {
            await next(context);
        }
        finally
        {
            response.Body = originalBody;
        }

        var content = page.ToArray();
        if (response.StatusCode == StatusCodes.Status200OK && AddScript(content) is { } changedContent)
        {
            content = changedContent;
            response.ContentLength = content.Length;

            // These values describe the original file. With them, a browser can keep a page without the script.
            response.Headers.Remove(HeaderNames.ETag);
            response.Headers.Remove(HeaderNames.LastModified);
        }

        await response.Body.WriteAsync(content, context.RequestAborted);
    }

    /// <summary>Prevents a compressed, partial or "not modified" response, because these do not contain the page text.</summary>
    private static void RequestFullPage(IHeaderDictionary headers)
    {
        headers.Remove(HeaderNames.AcceptEncoding);
        headers.Remove(HeaderNames.IfNoneMatch);
        headers.Remove(HeaderNames.IfModifiedSince);
        headers.Remove(HeaderNames.Range);
    }

    /// <summary>Returns the page with the script, or <see langword="null"/> if the page has no head element.</summary>
    private static byte[]? AddScript(byte[] page)
    {
        var html = Encoding.UTF8.GetString(page);
        var headEnd = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
        return headEnd < 0 ? null : Encoding.UTF8.GetBytes(html.Insert(headEnd, _scriptTag));
    }
}
