using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.Anime4K.Web;

/// <summary>Sends the browser files of the plugin.</summary>
[ApiController]
[AllowAnonymous] // The browser loads the script before the user signs in.
[Route(ClientFiles.RoutePrefix)]
public sealed class ClientFilesController : ControllerBase
{
    private const string CacheForOneYear = "public, max-age=31536000, immutable";

    [HttpGet("{fileName}")]
    public IActionResult GetFile(string fileName)
    {
        var file = ClientFiles.Open(fileName);
        if (file is null)
        {
            return NotFound();
        }

        // The address of each file changes with its content: the entry file has a version, the other files have a hash.
        Response.Headers.CacheControl = CacheForOneYear;
        return File(file, "text/javascript; charset=utf-8");
    }
}
