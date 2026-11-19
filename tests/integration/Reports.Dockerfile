FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /source
COPY . .
RUN dotnet restore ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj
RUN dotnet tool install --tool-path /tools dotnet-ef --version 8.0.8
RUN dotnet publish ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj -c Release -o /out
RUN POSTGRES_PASSWORD="$(cat /proc/sys/kernel/random/uuid)" /tools/dotnet-ef migrations bundle --project ScamRadar.Reports.Api -o /out/migrate

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /out ./
USER app
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "./migrate && dotnet ScamRadar.Reports.Api.dll"]
