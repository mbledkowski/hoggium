package geo

import (
	"errors"
	"log"
	"net"
	"os"
	"strings"

	"github.com/oschwald/maxminddb-golang"
)

type MaxMindLocator struct {
	db *maxminddb.Reader
}

type GeoLookupResult struct {
	Latitude    float64
	Longitude   float64
	CountryCode string
}

type GeoLocator interface {
	Lookup(ipString string) (GeoLookupResult, error)
}

func NewMaxMindGeoLocator(dbPath string) (*MaxMindLocator, error) {
	db, err := maxminddb.Open(dbPath)
	if err != nil {
		return nil, err
	}

	return &MaxMindLocator{
		db: db,
	}, nil
}

func OpenOptionalMaxMindGeoLocator(dbPath string) GeoLocator {
	trimmed := strings.TrimSpace(dbPath)
	if trimmed == "" {
		log.Printf("GeoIP MMDB path is not configured; GeoIP enrichment disabled")
		return nil
	}

	locator, err := NewMaxMindGeoLocator(trimmed)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			log.Printf("GeoIP MMDB not found at %s; GeoIP enrichment disabled", trimmed)
		} else {
			log.Printf("ERROR: Failed to open GeoIP MMDB at %s: %v; GeoIP enrichment disabled", trimmed, err)
		}
		return nil
	}

	return locator
}

func (g *MaxMindLocator) Close() error {
	if g == nil || g.db == nil {
		return nil
	}
	return g.db.Close()
}

func (g *MaxMindLocator) Lookup(ipString string) (GeoLookupResult, error) {
	if g == nil || g.db == nil {
		return GeoLookupResult{}, nil
	}

	ip := net.ParseIP(ipString)
	if ip == nil {
		return GeoLookupResult{}, errors.New("invalid IP address")
	}

	var record struct {
		Location struct {
			Latitude  float64 `maxminddb:"latitude"`
			Longitude float64 `maxminddb:"longitude"`
		} `maxminddb:"location"`
		Country struct {
			ISOCode string `maxminddb:"iso_code"`
		} `maxminddb:"country"`
	}

	err := g.db.Lookup(ip, &record)
	if err != nil {
		return GeoLookupResult{}, err
	}
	return GeoLookupResult{
		Latitude:    record.Location.Latitude,
		Longitude:   record.Location.Longitude,
		CountryCode: record.Country.ISOCode,
	}, nil
}
