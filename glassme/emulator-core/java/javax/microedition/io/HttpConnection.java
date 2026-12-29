package javax.microedition.io;

public interface HttpConnection extends ContentConnection {
    String GET = "GET", POST = "POST", HEAD = "HEAD";
    int HTTP_OK = 200, HTTP_NOT_FOUND = 404;
    int getResponseCode() throws java.io.IOException;
    String getResponseMessage() throws java.io.IOException;
    void setRequestMethod(String m) throws java.io.IOException;
    void setRequestProperty(String k, String v) throws java.io.IOException;
    String getHeaderField(String n) throws java.io.IOException;
}
