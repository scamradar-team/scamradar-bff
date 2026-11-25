FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj ScamRadar.Reports.Api/
RUN dotnet restore ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj
COPY ScamRadar.Reports.Api/ ScamRadar.Reports.Api/
RUN dotnet tool install --global dotnet-ef --version 8.0.8
ENV PATH="/root/.dotnet/tools:${PATH}"
RUN dotnet ef migrations bundle \
    --project ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj \
    --startup-project ScamRadar.Reports.Api/ScamRadar.Reports.Api.csproj \
    --configuration Release \
    --output /app/efbundle

FROM mcr.microsoft.com/dotnet/sdk:8.0
WORKDIR /app
COPY --from=build /app/efbundle /app/efbundle
ENTRYPOINT ["/app/efbundle"]
