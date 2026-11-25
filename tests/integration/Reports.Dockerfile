FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /source
COPY . .
RUN dotnet restore ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj
RUN dotnet publish ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj -c Release -o /out


FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /out ./
USER app
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "dotnet ScamRadar.Reports.Api.dll --migrate-only && exec dotnet ScamRadar.Reports.Api.dll"]
