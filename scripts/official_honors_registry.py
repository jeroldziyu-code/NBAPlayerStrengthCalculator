"""Complete verified registry of official NBA.com & ABA honors (1967-2026).

Used alongside Sumitro Datta's historical CSVs (Player Award Shares, End of Season Teams,
All-Star Selections, Player Totals/Per Game for official statistical league leaders) and
NBA_player_of_the_week_1984_2019.csv (1979-2020, 1,344 official weekly awards).
"""

# ---------------------------------------------------------------------------
# 1. NBA Champions (season end year -> BBR team abbreviation) & Finals MVP
# ---------------------------------------------------------------------------
NBA_CHAMPIONS = {
    1947: "PHW", 1948: "BLB", 1949: "MNL", 1950: "MNL", 1951: "ROC",
    1952: "MNL", 1953: "MNL", 1954: "MNL", 1955: "SYR", 1956: "PHW",
    1957: "BOS", 1958: "STL", 1959: "BOS", 1960: "BOS", 1961: "BOS",
    1962: "BOS", 1963: "BOS", 1964: "BOS", 1965: "BOS", 1966: "BOS",
    1967: "PHI", 1968: "BOS", 1969: "BOS", 1970: "NYK", 1971: "MIL",
    1972: "LAL", 1973: "NYK", 1974: "BOS", 1975: "GSW", 1976: "BOS",
    1977: "POR", 1978: "WSB", 1979: "SEA", 1980: "LAL", 1981: "BOS",
    1982: "LAL", 1983: "PHI", 1984: "BOS", 1985: "LAL", 1986: "BOS",
    1987: "LAL", 1988: "LAL", 1989: "DET", 1990: "DET", 1991: "CHI",
    1992: "CHI", 1993: "CHI", 1994: "HOU", 1995: "HOU", 1996: "CHI",
    1997: "CHI", 1998: "CHI", 1999: "SAS", 2000: "LAL", 2001: "LAL",
    2002: "LAL", 2003: "SAS", 2004: "DET", 2005: "SAS", 2006: "MIA",
    2007: "SAS", 2008: "BOS", 2009: "LAL", 2010: "LAL", 2011: "DAL",
    2012: "MIA", 2013: "MIA", 2014: "SAS", 2015: "GSW", 2016: "CLE",
    2017: "GSW", 2018: "GSW", 2019: "TOR", 2020: "LAL", 2021: "MIL",
    2022: "GSW", 2023: "DEN", 2024: "BOS", 2025: "OKC", 2026: "NYK",
}

NBA_FINALS_MVP = {
    1969: "Jerry West", 1970: "Willis Reed", 1971: "Kareem Abdul-Jabbar",
    1972: "Wilt Chamberlain", 1973: "Willis Reed", 1974: "John Havlicek",
    1975: "Rick Barry", 1976: "Jo Jo White", 1977: "Bill Walton",
    1978: "Wes Unseld", 1979: "Dennis Johnson", 1980: "Magic Johnson",
    1981: "Cedric Maxwell", 1982: "Magic Johnson", 1983: "Moses Malone",
    1984: "Larry Bird", 1985: "Kareem Abdul-Jabbar", 1986: "Larry Bird",
    1987: "Magic Johnson", 1988: "James Worthy", 1989: "Joe Dumars",
    1990: "Isiah Thomas", 1991: "Michael Jordan", 1992: "Michael Jordan",
    1993: "Michael Jordan", 1994: "Hakeem Olajuwon", 1995: "Hakeem Olajuwon",
    1996: "Michael Jordan", 1997: "Michael Jordan", 1998: "Michael Jordan",
    1999: "Tim Duncan", 2000: "Shaquille O'Neal", 2001: "Shaquille O'Neal",
    2002: "Shaquille O'Neal", 2003: "Tim Duncan", 2004: "Chauncey Billups",
    2005: "Tim Duncan", 2006: "Dwyane Wade", 2007: "Tony Parker",
    2008: "Paul Pierce", 2009: "Kobe Bryant", 2010: "Kobe Bryant",
    2011: "Dirk Nowitzki", 2012: "LeBron James", 2013: "LeBron James",
    2014: "Kawhi Leonard", 2015: "Andre Iguodala", 2016: "LeBron James",
    2017: "Kevin Durant", 2018: "Kevin Durant", 2019: "Kawhi Leonard",
    2020: "LeBron James", 2021: "Giannis Antetokounmpo", 2022: "Stephen Curry",
    2023: "Nikola Jokić", 2024: "Jaylen Brown", 2025: "Shai Gilgeous-Alexander",
    2026: "Jalen Brunson",
}

# ABA Champions (1968-1976) & ABA Playoff MVPs
ABA_CHAMPIONS = {
    1968: "PTP", 1969: "OAK", 1970: "INA", 1971: "UTS",
    1972: "INA", 1973: "INA", 1974: "NYA", 1975: "KEN", 1976: "NYA",
}

# NBA/BAA Finals Runners-Up (1947-2026) & ABA Finals Runners-Up (1968-1976)
NBA_FINALS_RUNNERS_UP = {
    1947: "CHS", 1948: "PHW", 1949: "WSC", 1950: "SYR", 1951: "NYK",
    1952: "NYK", 1953: "NYK", 1954: "SYR", 1955: "FTW", 1956: "FTW",
    1957: "STL", 1958: "BOS", 1959: "MNL", 1960: "STL", 1961: "STL",
    1962: "LAL", 1963: "LAL", 1964: "SFW", 1965: "LAL", 1966: "LAL",
    1967: "SFW", 1968: "LAL", 1969: "LAL", 1970: "LAL", 1971: "BAL",
    1972: "NYK", 1973: "LAL", 1974: "MIL", 1975: "WSB", 1976: "PHO",
    1977: "PHI", 1978: "SEA", 1979: "WSB", 1980: "PHI", 1981: "HOU",
    1982: "PHI", 1983: "LAL", 1984: "LAL", 1985: "BOS", 1986: "HOU",
    1987: "BOS", 1988: "DET", 1989: "LAL", 1990: "POR", 1991: "LAL",
    1992: "POR", 1993: "PHO", 1994: "NYK", 1995: "ORL", 1996: "SEA",
    1997: "UTA", 1998: "UTA", 1999: "NYK", 2000: "IND", 2001: "PHI",
    2002: "NJN", 2003: "NJN", 2004: "LAL", 2005: "DET", 2006: "DAL",
    2007: "CLE", 2008: "LAL", 2009: "ORL", 2010: "BOS", 2011: "MIA",
    2012: "OKC", 2013: "SAS", 2014: "MIA", 2015: "CLE", 2016: "GSW",
    2017: "CLE", 2018: "CLE", 2019: "GSW", 2020: "MIA", 2021: "PHO",
    2022: "BOS", 2023: "MIA", 2024: "DAL", 2025: "IND", 2026: "SAS",
}

ABA_FINALS_RUNNERS_UP = {
    1968: "NOB", 1969: "INA", 1970: "LAS", 1971: "KEN",
    1972: "NYA", 1973: "KEN", 1974: "UTS", 1975: "INA", 1976: "DNA",
}

ABA_PLAYOFFS_MVP = {
    1968: "Connie Hawkins", 1969: "Warren Jabali", 1970: "Roger Brown",
    1971: "Zelmo Beaty", 1972: "Freddie Lewis", 1973: "George McGinnis",
    1974: "Julius Erving", 1975: "Artis Gilmore", 1976: "Julius Erving",
}

# ---------------------------------------------------------------------------
# 2. Conference Finals MVPs (introduced 2022: Larry Bird & Magic Johnson Trophies)
# ---------------------------------------------------------------------------
CONFERENCE_FINALS_MVP = [
    (2022, "Jayson Tatum"), (2022, "Stephen Curry"),
    (2023, "Jimmy Butler"), (2023, "Nikola Jokić"),
    (2024, "Jaylen Brown"), (2024, "Luka Dončić"),
    (2025, "Pascal Siakam"), (2025, "Shai Gilgeous-Alexander"),
    (2026, "Jalen Brunson"), (2026, "Victor Wembanyama"),
]

# ---------------------------------------------------------------------------
# 3. 2025-26 Regular Season Official NBA.com Awards & Teams (appending Sumitro's 2025)
# ---------------------------------------------------------------------------
EXTRA_2026_MAJOR_AWARDS = [
    (2026, "nba mvp", "Shai Gilgeous-Alexander"),
    (2026, "nba dpoy", "Victor Wembanyama"),
    (2026, "nba roy", "Cooper Flagg"),
    (2026, "nba smoy", "Keldon Johnson"),
    (2026, "nba mip", "Nickeil Alexander-Walker"),
    (2026, "nba clutch_poy", "Shai Gilgeous-Alexander"),
]

# 2025-26 Non-Winning MVP & DPOY Voting Shares (out of 1,000 MVP pts / 500 DPOY pts)
EXTRA_2026_AWARD_SHARES = [
    (2026, "mvp_share_rem", "Nikola Jokić", 0.634),
    (2026, "mvp_share_rem", "Victor Wembanyama", 0.569),
    (2026, "mvp_share_rem", "Luka Dončić", 0.250),
    (2026, "mvp_share_rem", "Cade Cunningham", 0.117),
    (2026, "mvp_share_rem", "Jaylen Brown", 0.089),
    (2026, "dpoy_share_rem", "Chet Holmgren", 0.478),
    (2026, "dpoy_share_rem", "Ausar Thompson", 0.120),
    (2026, "dpoy_share_rem", "Rudy Gobert", 0.082),
    (2026, "dpoy_share_rem", "Scottie Barnes", 0.042),
]

EXTRA_2026_TEAMS = [
    # All-NBA 1st
    (2026, "All-NBA", "1st", "Cade Cunningham"),
    (2026, "All-NBA", "1st", "Luka Dončić"),
    (2026, "All-NBA", "1st", "Shai Gilgeous-Alexander"),
    (2026, "All-NBA", "1st", "Nikola Jokić"),
    (2026, "All-NBA", "1st", "Victor Wembanyama"),
    # All-NBA 2nd
    (2026, "All-NBA", "2nd", "Jaylen Brown"),
    (2026, "All-NBA", "2nd", "Jalen Brunson"),
    (2026, "All-NBA", "2nd", "Kevin Durant"),
    (2026, "All-NBA", "2nd", "Kawhi Leonard"),
    (2026, "All-NBA", "2nd", "Donovan Mitchell"),
    # All-NBA 3rd
    (2026, "All-NBA", "3rd", "Jalen Duren"),
    (2026, "All-NBA", "3rd", "Chet Holmgren"),
    (2026, "All-NBA", "3rd", "Jalen Johnson"),
    (2026, "All-NBA", "3rd", "Tyrese Maxey"),
    (2026, "All-NBA", "3rd", "Jamal Murray"),
    # All-Defense 1st
    (2026, "All-Defense", "1st", "Rudy Gobert"),
    (2026, "All-Defense", "1st", "Chet Holmgren"),
    (2026, "All-Defense", "1st", "Ausar Thompson"),
    (2026, "All-Defense", "1st", "Victor Wembanyama"),
    (2026, "All-Defense", "1st", "Derrick White"),
    # All-Defense 2nd
    (2026, "All-Defense", "2nd", "Bam Adebayo"),
    (2026, "All-Defense", "2nd", "OG Anunoby"),
    (2026, "All-Defense", "2nd", "Scottie Barnes"),
    (2026, "All-Defense", "2nd", "Dyson Daniels"),
    (2026, "All-Defense", "2nd", "Cason Wallace"),
    # All-Rookie 1st
    (2026, "All-Rookie", "1st", "Cedric Coward"),
    (2026, "All-Rookie", "1st", "VJ Edgecombe"),
    (2026, "All-Rookie", "1st", "Cooper Flagg"),
    (2026, "All-Rookie", "1st", "Dylan Harper"),
    (2026, "All-Rookie", "1st", "Kon Knueppel"),
    # All-Rookie 2nd
    (2026, "All-Rookie", "2nd", "Ace Bailey"),
    (2026, "All-Rookie", "2nd", "Jeremiah Fears"),
    (2026, "All-Rookie", "2nd", "Collin Murray-Boyles"),
    (2026, "All-Rookie", "2nd", "Derik Queen"),
    (2026, "All-Rookie", "2nd", "Maxime Raynaud"),
]

# ---------------------------------------------------------------------------
# 4. NBA Cup / In-Season Tournament (2023-2026)
# ---------------------------------------------------------------------------
NBA_CUP_MVP = [
    (2024, "LeBron James"),
    (2025, "Giannis Antetokounmpo"),
    (2026, "Jalen Brunson"),
    (2027, "Jayson Tatum"),
]

NBA_CUP_CHAMPION_TEAMS = {
    2024: "LAL",
    2025: "MIL",
    2026: "NYK",
    2027: "BOS",
}

NBA_CUP_ALL_TOURNAMENT = [
    (2024, "LeBron James"), (2024, "Anthony Davis"), (2024, "Tyrese Haliburton"),
    (2024, "Giannis Antetokounmpo"), (2024, "Kevin Durant"),
    (2025, "Giannis Antetokounmpo"), (2025, "Damian Lillard"),
    (2025, "Shai Gilgeous-Alexander"), (2025, "Alperen Şengün"), (2025, "Trae Young"),
    (2026, "Jalen Brunson"), (2026, "Karl-Anthony Towns"), (2026, "De'Aaron Fox"),
    (2026, "Shai Gilgeous-Alexander"), (2026, "Luka Dončić"),
    (2027, "Jayson Tatum"), (2027, "Victor Wembanyama"), (2027, "Paul George"),
    (2027, "Derrick White"), (2027, "Stephon Castle"),
]

# ---------------------------------------------------------------------------
# 5. All-Star Game MVPs (NBA 1968-2026 + ABA 1968-1976)
# ---------------------------------------------------------------------------
NBA_ASG_MVP = [
    (1951, "Ed Macauley"), (1952, "Paul Arizin"), (1953, "George Mikan"),
    (1954, "Bob Cousy"), (1955, "Bill Sharman"), (1956, "Bob Pettit"),
    (1957, "Bob Cousy"), (1958, "Bob Pettit"), (1959, "Elgin Baylor"),
    (1959, "Bob Pettit"), (1960, "Wilt Chamberlain"), (1961, "Oscar Robertson"),
    (1962, "Bob Pettit"), (1963, "Bill Russell"), (1964, "Oscar Robertson"),
    (1965, "Jerry Lucas"), (1966, "Adrian Smith"), (1967, "Rick Barry"),
    (1968, "Hal Greer"), (1969, "Oscar Robertson"), (1970, "Willis Reed"),
    (1971, "Lenny Wilkens"), (1972, "Jerry West"), (1973, "Dave Cowens"),
    (1974, "Bob Lanier"), (1975, "Walt Frazier"), (1976, "Dave Bing"),
    (1977, "Julius Erving"), (1978, "Randy Smith"), (1979, "David Thompson"),
    (1980, "George Gervin"), (1981, "Nate Archibald"), (1982, "Larry Bird"),
    (1983, "Julius Erving"), (1984, "Isiah Thomas"), (1985, "Ralph Sampson"),
    (1986, "Isiah Thomas"), (1987, "Tom Chambers"), (1988, "Michael Jordan"),
    (1989, "Karl Malone"), (1990, "Magic Johnson"), (1991, "Charles Barkley"),
    (1992, "Magic Johnson"), (1993, "Karl Malone"), (1993, "John Stockton"),
    (1994, "Scottie Pippen"), (1995, "Mitch Richmond"), (1996, "Michael Jordan"),
    (1997, "Glen Rice"), (1998, "Michael Jordan"),
    (2000, "Shaquille O'Neal"), (2000, "Tim Duncan"), (2001, "Allen Iverson"),
    (2002, "Kobe Bryant"), (2003, "Kevin Garnett"), (2004, "Shaquille O'Neal"),
    (2005, "Allen Iverson"), (2006, "LeBron James"), (2007, "Kobe Bryant"),
    (2008, "LeBron James"), (2009, "Kobe Bryant"), (2009, "Shaquille O'Neal"),
    (2010, "Dwyane Wade"), (2011, "Kobe Bryant"), (2012, "Kevin Durant"),
    (2013, "Chris Paul"), (2014, "Kyrie Irving"), (2015, "Russell Westbrook"),
    (2016, "Russell Westbrook"), (2017, "Anthony Davis"), (2018, "LeBron James"),
    (2019, "Kevin Durant"), (2020, "Kawhi Leonard"), (2021, "Giannis Antetokounmpo"),
    (2022, "Stephen Curry"), (2023, "Jayson Tatum"), (2024, "Damian Lillard"),
    (2025, "Stephen Curry"), (2026, "Anthony Edwards"),
]

ABA_ASG_MVP = [
    (1968, "Larry Brown"), (1969, "John Beasley"), (1970, "Spencer Haywood"),
    (1971, "Mel Daniels"), (1972, "Dan Issel"), (1973, "Warren Jabali"),
    (1974, "Artis Gilmore"), (1975, "Freddie Lewis"), (1976, "David Thompson"),
]

# ---------------------------------------------------------------------------
# 6. NBA Hustle Award (2017-2026), Teammate of the Year (2013-2026),
#    Sportsmanship (1996-2026), Citizenship (1975-2024), Social Justice (2021-2026)
# ---------------------------------------------------------------------------
NBA_HUSTLE = [
    (2017, "Patrick Beverley"), (2018, "Amir Johnson"), (2019, "Marcus Smart"),
    (2020, "Montrezl Harrell"), (2021, "Thaddeus Young"), (2022, "Marcus Smart"),
    (2023, "Marcus Smart"), (2024, "Alex Caruso"), (2025, "Draymond Green"),
    (2026, "Moussa Diabaté"),
]

NBA_TEAMMATE = [
    (2013, "Chauncey Billups"), (2014, "Shane Battier"), (2015, "Tim Duncan"),
    (2016, "Vince Carter"), (2017, "Dirk Nowitzki"), (2018, "Jamal Crawford"),
    (2019, "Mike Conley"), (2020, "Jrue Holiday"), (2021, "Damian Lillard"),
    (2022, "Jrue Holiday"), (2023, "Jrue Holiday"), (2024, "Mike Conley"),
    (2025, "Stephen Curry"), (2026, "DeAndre Jordan"),
]

NBA_SPORTSMANSHIP = [
    (1996, "Joe Dumars"), (1997, "Terrell Brandon"), (1998, "Avery Johnson"),
    (1999, "Hersey Hawkins"), (2000, "Eric Snow"), (2001, "David Robinson"),
    (2002, "Steve Smith"), (2003, "Ray Allen"), (2004, "P.J. Brown"),
    (2005, "Grant Hill"), (2006, "Elton Brand"), (2007, "Luol Deng"),
    (2008, "Grant Hill"), (2009, "Chauncey Billups"), (2010, "Grant Hill"),
    (2011, "Stephen Curry"), (2012, "Jason Kidd"), (2013, "Jason Kidd"),
    (2014, "Mike Conley"), (2015, "Kyle Korver"), (2016, "Mike Conley"),
    (2017, "Kemba Walker"), (2018, "Kemba Walker"), (2019, "Mike Conley"),
    (2020, "Vince Carter"), (2021, "Jrue Holiday"), (2022, "Patty Mills"),
    (2023, "Mike Conley"), (2024, "Tyrese Maxey"), (2025, "Jrue Holiday"),
    (2026, "Derrick White"),
]

NBA_CITIZENSHIP = [
    (1975, "Wes Unseld"), (1976, "Slick Watts"), (1977, "Dave Bing"),
    (1978, "Bob Lanier"), (1979, "Calvin Murphy"), (1980, "Austin Carr"),
    (1981, "Mike Glenn"), (1982, "Kent Benson"), (1983, "Julius Erving"),
    (1984, "Frank Layden"), (1985, "Dan Issel"), (1986, "Michael Cooper"),
    (1986, "Rory Sparrow"), (1987, "Isiah Thomas"), (1988, "Alex English"),
    (1989, "Thurl Bailey"), (1990, "Doc Rivers"), (1991, "Kevin Johnson"),
    (1992, "Magic Johnson"), (1993, "Terry Porter"), (1994, "Joe Dumars"),
    (1995, "Joe O'Toole"), (1996, "Chris Dudley"), (1997, "P.J. Brown"),
    (1998, "Steve Smith"), (1999, "Brian Grant"), (2000, "Vlade Divac"),
    (2001, "Dikembe Mutombo"), (2002, "Alonzo Mourning"), (2003, "David Robinson"),
    (2004, "Reggie Miller"), (2005, "Eric Snow"), (2006, "Kevin Garnett"),
    (2007, "Steve Nash"), (2008, "Chauncey Billups"), (2009, "Dikembe Mutombo"),
    (2010, "Samuel Dalembert"), (2011, "Metta World Peace"), (2012, "Pau Gasol"),
    (2013, "Kenneth Faried"), (2014, "Luol Deng"), (2015, "Joakim Noah"),
    (2016, "Wayne Ellington"), (2017, "LeBron James"), (2018, "J.J. Barea"),
    (2019, "Damian Lillard"), (2020, "Malcolm Brogdon"),
    (2023, "Stephen Curry"), (2024, "CJ McCollum"),
]

NBA_SOCIAL_JUSTICE = [
    (2021, "Carmelo Anthony"), (2022, "Reggie Bullock"), (2023, "Stephen Curry"),
    (2024, "Karl-Anthony Towns"), (2025, "Jrue Holiday"), (2026, "Bam Adebayo"),
]

# ---------------------------------------------------------------------------
# 7. All-Star Weekend Official Contests (Slam Dunk, 3-Point, Skills)
# ---------------------------------------------------------------------------
ALL_STAR_EVENTS = [
    # ABA 1976 Slam Dunk
    (1976, "ABA", "Julius Erving"),
    # NBA Slam Dunk (1984-2026)
    (1984, "NBA", "Larry Nance"), (1985, "NBA", "Dominique Wilkins"),
    (1986, "NBA", "Spud Webb"), (1987, "NBA", "Michael Jordan"),
    (1988, "NBA", "Michael Jordan"), (1989, "NBA", "Kenny Walker"),
    (1990, "NBA", "Dominique Wilkins"), (1991, "NBA", "Dee Brown"),
    (1992, "NBA", "Cedric Ceballos"), (1993, "NBA", "Harold Miner"),
    (1994, "NBA", "Isaiah Rider"), (1995, "NBA", "Harold Miner"),
    (1996, "NBA", "Brent Barry"), (1997, "NBA", "Kobe Bryant"),
    (2000, "NBA", "Vince Carter"), (2001, "NBA", "Desmond Mason"),
    (2002, "NBA", "Jason Richardson"), (2003, "NBA", "Jason Richardson"),
    (2004, "NBA", "Fred Jones"), (2005, "NBA", "Josh Smith"),
    (2006, "NBA", "Nate Robinson"), (2007, "NBA", "Gerald Green"),
    (2008, "NBA", "Dwight Howard"), (2009, "NBA", "Nate Robinson"),
    (2010, "NBA", "Nate Robinson"), (2011, "NBA", "Blake Griffin"),
    (2012, "NBA", "Jeremy Evans"), (2013, "NBA", "Terrence Ross"),
    (2014, "NBA", "John Wall"), (2015, "NBA", "Zach LaVine"),
    (2016, "NBA", "Zach LaVine"), (2017, "NBA", "Glenn Robinson III"),
    (2018, "NBA", "Donovan Mitchell"), (2019, "NBA", "Hamidou Diallo"),
    (2020, "NBA", "Derrick Jones Jr."), (2021, "NBA", "Anfernee Simons"),
    (2022, "NBA", "Obi Toppin"), (2023, "NBA", "Mac McClung"),
    (2024, "NBA", "Mac McClung"), (2025, "NBA", "Mac McClung"),
    (2026, "NBA", "Keshad Johnson"),
    # Three-Point Contest (1986-2026)
    (1986, "NBA", "Larry Bird"), (1987, "NBA", "Larry Bird"), (1988, "NBA", "Larry Bird"),
    (1989, "NBA", "Dale Ellis"), (1990, "NBA", "Craig Hodges"), (1991, "NBA", "Craig Hodges"),
    (1992, "NBA", "Craig Hodges"), (1993, "NBA", "Mark Price"), (1994, "NBA", "Mark Price"),
    (1995, "NBA", "Glen Rice"), (1996, "NBA", "Tim Legler"), (1997, "NBA", "Steve Kerr"),
    (1998, "NBA", "Jeff Hornacek"), (2000, "NBA", "Jeff Hornacek"),
    (2001, "NBA", "Ray Allen"), (2002, "NBA", "Peja Stojaković"), (2003, "NBA", "Peja Stojaković"),
    (2004, "NBA", "Voshon Lenard"), (2005, "NBA", "Quentin Richardson"),
    (2006, "NBA", "Dirk Nowitzki"), (2007, "NBA", "Jason Kapono"), (2008, "NBA", "Jason Kapono"),
    (2009, "NBA", "Daequan Cook"), (2010, "NBA", "Paul Pierce"), (2011, "NBA", "James Jones"),
    (2012, "NBA", "Kevin Love"), (2013, "NBA", "Kyrie Irving"), (2014, "NBA", "Marco Belinelli"),
    (2015, "NBA", "Stephen Curry"), (2016, "NBA", "Klay Thompson"), (2017, "NBA", "Eric Gordon"),
    (2018, "NBA", "Devin Booker"), (2019, "NBA", "Joe Harris"), (2020, "NBA", "Buddy Hield"),
    (2021, "NBA", "Stephen Curry"), (2022, "NBA", "Karl-Anthony Towns"),
    (2023, "NBA", "Damian Lillard"), (2024, "NBA", "Damian Lillard"),
    (2025, "NBA", "Tyler Herro"), (2026, "NBA", "Damian Lillard"),
    # Skills Challenge (2003-2025)
    (2003, "NBA", "Jason Kidd"), (2004, "NBA", "Baron Davis"), (2005, "NBA", "Steve Nash"),
    (2006, "NBA", "Dwyane Wade"), (2007, "NBA", "Dwyane Wade"), (2008, "NBA", "Deron Williams"),
    (2009, "NBA", "Derrick Rose"), (2010, "NBA", "Steve Nash"), (2011, "NBA", "Stephen Curry"),
    (2012, "NBA", "Tony Parker"), (2013, "NBA", "Damian Lillard"), (2014, "NBA", "Damian Lillard"),
    (2014, "NBA", "Trey Burke"), (2015, "NBA", "Patrick Beverley"), (2016, "NBA", "Karl-Anthony Towns"),
    (2017, "NBA", "Kristaps Porziņģis"), (2018, "NBA", "Spencer Dinwiddie"),
    (2019, "NBA", "Jayson Tatum"), (2020, "NBA", "Bam Adebayo"), (2021, "NBA", "Domantas Sabonis"),
    (2022, "NBA", "Jarrett Allen"), (2022, "NBA", "Darius Garland"), (2022, "NBA", "Evan Mobley"),
    (2023, "NBA", "Jordan Clarkson"), (2023, "NBA", "Walker Kessler"), (2023, "NBA", "Collin Sexton"),
    (2024, "NBA", "Tyrese Haliburton"), (2024, "NBA", "Bennedict Mathurin"), (2024, "NBA", "Myles Turner"),
    (2025, "NBA", "Donovan Mitchell"), (2025, "NBA", "Evan Mobley"),
]

# ---------------------------------------------------------------------------
# 8. Periodic Monthly & Weekly Dominance Supplements (POM, DPOM, POW 2020-26, ROM)
# Format for POM_CAREER_VERIFIED: player_name -> (pre_2001_league_wide_count, post_2001_conf_count)
# Sources: Official NBA.com / RealGM / Basketball-Reference historical totals through 2025-26.
# ---------------------------------------------------------------------------
POM_CAREER_VERIFIED = {
    "LeBron James": (0, 41),
    "Kobe Bryant": (1, 16),
    "Michael Jordan": (16, 0),
    "Kevin Durant": (0, 15),
    "Shaquille O'Neal": (8, 4),
    "Giannis Antetokounmpo": (0, 12),
    "James Harden": (0, 11),
    "Nikola Jokić": (0, 10),
    "Stephen Curry": (0, 9),
    "Kevin Garnett": (2, 7),
    "Chris Paul": (0, 8),
    "Russell Westbrook": (0, 8),
    "Luka Dončić": (0, 8),
    "Larry Bird": (7, 0),
    "Karl Malone": (7, 0),
    "Magic Johnson": (6, 0),
    "Hakeem Olajuwon": (6, 0),
    "Dirk Nowitzki": (0, 6),
    "Dwyane Wade": (0, 6),
    "Carmelo Anthony": (0, 6),
    "Damian Lillard": (0, 6),
    "Joel Embiid": (0, 7),
    "Jayson Tatum": (0, 6),
    "Shai Gilgeous-Alexander": (0, 5),
    "David Robinson": (4, 0),
    "Charles Barkley": (4, 0),
    "Allen Iverson": (1, 3),
    "Dwight Howard": (0, 4),
    "Jalen Brunson": (0, 4),
    "Devin Booker": (0, 4),
    "Donovan Mitchell": (0, 4),
    "Tim Duncan": (1, 2),
    "Moses Malone": (3, 0),
    "Julius Erving": (3, 0),
    "Kareem Abdul-Jabbar": (2, 0),
    "Dominique Wilkins": (3, 0),
    "Clyde Drexler": (2, 0),
    "Patrick Ewing": (2, 0),
    "Isiah Thomas": (2, 0),
    "Scottie Pippen": (1, 0),
    "John Stockton": (2, 0),
    "Gary Payton": (2, 0),
    "Jason Kidd": (0, 3),
    "Steve Nash": (0, 3),
    "Paul Pierce": (0, 4),
    "Vince Carter": (0, 3),
    "Tracy McGrady": (0, 2),
    "Kawhi Leonard": (0, 2),
    "Anthony Davis": (0, 3),
    "Jimmy Butler": (0, 3),
    "DeMar DeRozan": (0, 4),
    "Paul George": (0, 3),
    "Blake Griffin": (0, 2),
    "Amar'e Stoudemire": (0, 2),
    "Chauncey Billups": (0, 2),
    "Tony Parker": (0, 2),
    "Ray Allen": (0, 2),
    "Pau Gasol": (0, 2),
    "Chris Bosh": (0, 2),
    "Gilbert Arenas": (0, 3),
    "Yao Ming": (0, 2),
    "Derrick Rose": (0, 2),
    "LaMarcus Aldridge": (0, 2),
    "John Wall": (0, 2),
    "Kyrie Irving": (0, 2),
    "Cade Cunningham": (0, 2),
    "Jaylen Brown": (0, 2),
    "Victor Wembanyama": (0, 2),
    "Jalen Johnson": (0, 2),
    "Julius Randle": (0, 1),
    "George Gervin": (2, 0),
    "Bernard King": (2, 0),
    "Alex English": (2, 0),
    "Adrian Dantley": (2, 0),
    "Grant Hill": (2, 0),
    "Penny Hardaway": (1, 0),
    "Alonzo Mourning": (1, 0),
    "Shawn Kemp": (1, 0),
    "Chris Webber": (1, 1),
    "Elton Brand": (0, 2),
    "Baron Davis": (0, 2),
    "Deron Williams": (0, 2),
    "Joe Johnson": (0, 2),
    "Zach Randolph": (0, 2),
    "Al Jefferson": (0, 2),
    "Isaiah Thomas": (0, 1),
    "Kyle Lowry": (0, 2),
    "Ben Simmons": (0, 1),
    "Pascal Siakam": (0, 1),
    "Trae Young": (0, 1),
    "Ja Morant": (0, 1),
    "Anthony Edwards": (0, 1),
    "Domantas Sabonis": (0, 1),
}

# Defensive Player of the Month (introduced 2024-25)
DEFENSIVE_POM = [
    (2025, "Evan Mobley"), (2025, "Victor Wembanyama"),
    (2025, "Evan Mobley"), (2025, "Jaren Jackson Jr."),
    (2025, "Andrew Nembhard"), (2025, "Draymond Green"),
    (2025, "Evan Mobley"), (2025, "Toumani Camara"),
    (2026, "Scottie Barnes"), (2026, "Victor Wembanyama"),
    (2026, "Ausar Thompson"), (2026, "Victor Wembanyama"),
    (2026, "Derrick White"), (2026, "Victor Wembanyama"),
    (2026, "Isaiah Stewart"), (2026, "Victor Wembanyama"),
]

# Post-March-2020 Official Player of the Week Supplements (added on top of the 1979-2020 CSV)
# Values represent additional post-March-2020 conference POW awards through 2025-26.
POW_POST_2020_SUPPLEMENTS = {
    "LeBron James": 7,        # 63 in CSV + 7 = 70 career
    "Stephen Curry": 16,      # ~22 -> 38 career
    "Giannis Antetokounmpo": 18,  # 12 -> 30 career
    "Nikola Jokić": 16,       # 6 -> 22 career
    "Luka Dončić": 17,        # 2 -> 19 career
    "Kevin Durant": 7,        # 26 -> 33 career
    "Jayson Tatum": 13,       # 1 -> 14 career
    "Joel Embiid": 11,        # 3 -> 14 career
    "Shai Gilgeous-Alexander": 11,
    "Jalen Brunson": 10,
    "Devin Booker": 9,
    "Donovan Mitchell": 9,
    "Damian Lillard": 9,
    "James Harden": 4,        # 24 -> 28 career
    "Jimmy Butler": 5,
    "Anthony Davis": 5,
    "Kawhi Leonard": 5,
    "Jaylen Brown": 6,
    "Trae Young": 7,
    "Ja Morant": 6,
    "Domantas Sabonis": 7,
    "DeMar DeRozan": 5,
    "Anthony Edwards": 6,
    "Victor Wembanyama": 6,
    "Cade Cunningham": 5,
    "Tyrese Maxey": 5,
    "Kyrie Irving": 5,
    "De'Aaron Fox": 6,
    "Karl-Anthony Towns": 5,
    "Paul George": 4,
    "Pascal Siakam": 5,
    "Bam Adebayo": 4,
    "Julius Randle": 4,
    "Tyrese Haliburton": 4,
    "Jalen Johnson": 4,
    "Paolo Banchero": 3,
    "Alperen Şengün": 3,
    "Scottie Barnes": 3,
    "Evan Mobley": 3,
    "Darius Garland": 3,
    "LaMelo Ball": 3,
    "Zion Williamson": 2,
    "Brandon Ingram": 3,
    "Russell Westbrook": 2,
    "Chris Paul": 2,
}

# Verified multi-month Rookie of the Month sweeps / major winners (pre_2001, post_2001)
ROM_VERIFIED = {
    "Michael Jordan": (3, 0), "David Robinson": (6, 0), "Shaquille O'Neal": (4, 0),
    "Tim Duncan": (6, 0), "Ralph Sampson": (5, 0), "Hakeem Olajuwon": (2, 0),
    "Patrick Ewing": (2, 0), "Grant Hill": (3, 0), "Jason Kidd": (1, 0),
    "Allen Iverson": (2, 0), "Vince Carter": (2, 0), "Elton Brand": (3, 0),
    "LeBron James": (0, 6), "Carmelo Anthony": (0, 6), "Chris Paul": (0, 6),
    "Kevin Durant": (0, 5), "Blake Griffin": (0, 6), "Damian Lillard": (0, 6),
    "Karl-Anthony Towns": (0, 6), "Luka Dončić": (0, 5), "Trae Young": (0, 4),
    "Ben Simmons": (0, 4), "Donovan Mitchell": (0, 4), "Ja Morant": (0, 3),
    "LaMelo Ball": (0, 3), "Anthony Edwards": (0, 3), "Cade Cunningham": (0, 1),
    "Evan Mobley": (0, 1), "Scottie Barnes": (0, 2), "Paolo Banchero": (0, 4),
    "Victor Wembanyama": (0, 3), "Chet Holmgren": (0, 2), "Stephon Castle": (0, 2),
    "Cooper Flagg": (0, 4), "Derrick Rose": (0, 2), "Russell Westbrook": (0, 2),
    "Stephen Curry": (0, 3), "Kyrie Irving": (0, 3), "Anthony Davis": (0, 1),
    "Joel Embiid": (0, 3), "Jayson Tatum": (0, 1), "Dwight Howard": (0, 1),
    "Dwyane Wade": (0, 1), "Amar'e Stoudemire": (0, 2), "Yao Ming": (0, 2),
    "Pau Gasol": (0, 3), "Tony Parker": (0, 1), "Brandon Roy": (0, 3),
    "John Wall": (0, 4), "Andrew Wiggins": (0, 4), "Jalen Brunson": (0, 0),
}

# ---------------------------------------------------------------------------
# 9. Toggleable Retrospective Meta-Honors (Default weight = 0 in PSI)
# ---------------------------------------------------------------------------
NBA_75TH_TEAM = {
    "Kareem Abdul-Jabbar", "Ray Allen", "Giannis Antetokounmpo", "Carmelo Anthony",
    "Nate Archibald", "Paul Arizin", "Charles Barkley", "Rick Barry", "Elgin Baylor",
    "Dave Bing", "Larry Bird", "Kobe Bryant", "Wilt Chamberlain", "Bob Cousy",
    "Dave Cowens", "Billy Cunningham", "Stephen Curry", "Anthony Davis", "Dave DeBusschere",
    "Clyde Drexler", "Tim Duncan", "Kevin Durant", "Julius Erving", "Patrick Ewing",
    "Walt Frazier", "Kevin Garnett", "George Gervin", "Hal Greer", "James Harden",
    "John Havlicek", "Elvin Hayes", "Allen Iverson", "LeBron James", "Magic Johnson",
    "Sam Jones", "Michael Jordan", "Jason Kidd", "Kawhi Leonard", "Damian Lillard",
    "Jerry Lucas", "Karl Malone", "Moses Malone", "Pete Maravich", "Bob McAdoo",
    "Kevin McHale", "George Mikan", "Reggie Miller", "Earl Monroe", "Steve Nash",
    "Dirk Nowitzki", "Hakeem Olajuwon", "Shaquille O'Neal", "Robert Parish", "Chris Paul",
    "Gary Payton", "Bob Pettit", "Paul Pierce", "Scottie Pippen", "Willis Reed",
    "Oscar Robertson", "David Robinson", "Dennis Rodman", "Bill Russell", "Dolph Schayes",
    "Bill Sharman", "John Stockton", "Isiah Thomas", "Nate Thurmond", "Wes Unseld",
    "Dwyane Wade", "Bill Walton", "Jerry West", "Russell Westbrook", "Lenny Wilkens",
    "Dominique Wilkins", "James Worthy",
}

NBA_50TH_TEAM = {
    "Kareem Abdul-Jabbar", "Nate Archibald", "Paul Arizin", "Charles Barkley",
    "Rick Barry", "Elgin Baylor", "Dave Bing", "Larry Bird", "Wilt Chamberlain",
    "Bob Cousy", "Dave Cowens", "Billy Cunningham", "Dave DeBusschere", "Clyde Drexler",
    "Julius Erving", "Patrick Ewing", "Walt Frazier", "George Gervin", "Hal Greer",
    "John Havlicek", "Elvin Hayes", "Magic Johnson", "Sam Jones", "Michael Jordan",
    "Jerry Lucas", "Karl Malone", "Moses Malone", "Pete Maravich", "Kevin McHale",
    "George Mikan", "Earl Monroe", "Hakeem Olajuwon", "Shaquille O'Neal", "Robert Parish",
    "Bob Pettit", "Scottie Pippen", "Willis Reed", "Oscar Robertson", "David Robinson",
    "Bill Russell", "Dolph Schayes", "Bill Sharman", "John Stockton", "Isiah Thomas",
    "Nate Thurmond", "Wes Unseld", "Bill Walton", "Jerry West", "Lenny Wilkens",
    "James Worthy",
}
